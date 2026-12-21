import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import sharp from "sharp";
import { createApp } from "../../app.js";
import {
  calculateCsiSummary,
  getCachedCsiSummary,
  setCachedCsiSummary,
} from "../../core/csi-engine/index.js";
import { prisma } from "../../core/prisma.js";
import { disconnectRedis } from "../../core/redis.js";
import { deleteObject } from "../../core/storage/index.js";
import { PublicPortalService } from "./public-portal.service.js";

function buildValidCategoryAAnswers(withLowScore = true) {
  return [
    { indicatorCode: "A1", importance: 5, satisfaction: 5 },
    { indicatorCode: "A2", importance: 5, satisfaction: 4 },
    {
      indicatorCode: "A3",
      importance: 5,
      satisfaction: withLowScore ? 2 : 5,
      ...(withLowScore ? { reason: "Koordinasi awal kebutuhan teknis perlu dipercepat minimal 2 hari." } : {}),
    },
    { indicatorCode: "A4", importance: 4, satisfaction: 4 },
    { indicatorCode: "A5", importance: 4, satisfaction: 5 },
  ];
}

describe("MOD-01 (public-portal) — Unit & Live MySQL + Redis + RustFS Integration", () => {
  const createdSurveyIds: string[] = [];
  const createdComplaintIds: string[] = [];
  const createdQrIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdRecipientIds: string[] = [];
  const createdRefNos: string[] = [];
  const uploadedS3Keys: Array<{ key: string; bucket: string }> = [];

  after(async () => {
    try {
      for (const obj of uploadedS3Keys) {
        await deleteObject(obj.key, { bucket: obj.bucket }).catch(() => undefined);
      }
      if (createdRefNos.length > 0) {
        await prisma.emailLog.deleteMany({
          where: { referenceNo: { in: createdRefNos } },
        });
      }
      if (createdRecipientIds.length > 0) {
        await prisma.notificationRecipient.deleteMany({
          where: { id: { in: createdRecipientIds } },
        });
      }
      if (createdComplaintIds.length > 0) {
        await prisma.complaint.deleteMany({
          where: { id: { in: createdComplaintIds } },
        });
      }
      if (createdSurveyIds.length > 0) {
        await prisma.surveyResponse.deleteMany({
          where: { id: { in: createdSurveyIds } },
        });
      }
      if (createdQrIds.length > 0) {
        await prisma.qrLink.deleteMany({
          where: { id: { in: createdQrIds } },
        });
      }
      if (createdProjectIds.length > 0) {
        await prisma.project.deleteMany({
          where: { id: { in: createdProjectIds } },
        });
      }
    } finally {
      await disconnectRedis();
      await prisma.$disconnect();
    }
  });

  it("exposes CSR service metadata", () => {
    const service = new PublicPortalService();
    const meta = service.getModuleMetadata();
    assert.equal(meta.moduleCode, "MOD-01");
    assert.equal(meta.status, "active");
  });

  it("enforces read-only QR context, survey guards + CSI invalidation + notifications + idempotency, and one-way complaint with RustFS attachments", async () => {
    const app = createApp({
      qrLinksRouterOptions: {
        resolveRateLimit: { maxRequests: 100, windowMs: 60_000, redisClient: null },
      },
      publicPortalRouterOptions: {
        contextRateLimit: { maxRequests: 100, windowMs: 60_000, redisClient: null },
        submitRateLimit: { maxRequests: 100, windowMs: 60_000, redisClient: null },
        minFillTime: { minSeconds: 2 },
        turnstile: { secretKey: "", allowDevBypass: true, nodeEnv: "test" },
      },
    });
    const server = app.listen(0);
    const runSuffix = Date.now().toString(36).slice(-5).toUpperCase();

    try {
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;

      // Seed recipient aktif sementara agar email_logs (SURVEY_NEW, SURVEY_LOW_SCORE, COMPLAINT_NEW) teruji
      const recipient = await prisma.notificationRecipient.create({
        data: {
          name: `Tester MOD-01 ${runSuffix}`,
          email: `tester.m1.${runSuffix.toLowerCase()}@lrs.co.id`,
          notifySurvey: true,
          notifyLowScore: true,
          notifyComplaint: true,
          isActive: true,
        },
      });
      createdRecipientIds.push(recipient.id);

      // Seed proyek aktif + QR proyek terkunci Kategori A
      const project = await prisma.project.create({
        data: {
          code: `TST-M1-PRJ-${runSuffix}`,
          name: `Proyek Portal Publik ${runSuffix}`,
          clientName: "PT KAI Commuter",
          status: "ACTIVE",
        },
      });
      createdProjectIds.push(project.id);

      const qrShortCode = `m1qr${runSuffix.toLowerCase()}`;
      const qrLink = await prisma.qrLink.create({
        data: {
          qrCodeLabel: `QR-M1-${runSuffix}`,
          shortCode: qrShortCode,
          title: `Survei Proyek M1 ${runSuffix}`,
          type: "PROJECT",
          categoryMode: "LOCKED",
          lockedCategory: "A",
          projectId: project.id,
          prefillClientInstitution: "PT KAI Commuter",
        },
      });
      createdQrIds.push(qrLink.id);

      // 1. GET /api/public/context?qr=<code> bersifat READ-ONLY (openCount tetap 0!)
      const ctxRes = await fetch(`${baseUrl}/api/public/context?qr=${qrShortCode}`);
      assert.equal(ctxRes.status, 200);
      const ctxBody = (await ctxRes.json()) as {
        projects: Array<{ id: string }>;
        qrContext: { shortCode: string; categoryMode: string; lockedCategory: string } | null;
        qrError: unknown;
      };
      assert.ok(ctxBody.projects.some((p) => p.id === project.id));
      assert.equal(ctxBody.qrContext?.shortCode, qrShortCode);
      assert.equal(ctxBody.qrContext?.categoryMode, "LOCKED");
      assert.equal(ctxBody.qrContext?.lockedCategory, "A");
      assert.equal(ctxBody.qrError, null);

      const qrAfterCtx = await prisma.qrLink.findUniqueOrThrow({ where: { id: qrLink.id } });
      assert.equal(qrAfterCtx.openCount, 0, "GET /api/public/context MUST NOT increment openCount");

      // Resolve sekali lewat MOD-05 untuk memperoleh visitCode asli (openCount jadi 1)
      const resolveRes = await fetch(`${baseUrl}/api/qr-links/resolve/${qrShortCode}`);
      assert.equal(resolveRes.status, 200);
      const { visitCode } = (await resolveRes.json()) as { visitCode: string };

      const pastStartMs = Date.now() - 10_000;

      // 2. Uji penolakan guard & validasi pada POST /api/public/surveys
      // 2a. Tanpa Idempotency-Key -> 400
      const noIdempRes = await fetch(`${baseUrl}/api/public/surveys`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isAnonymous: true,
          category: "A",
          answers: buildValidCategoryAAnswers(false),
          consentAccepted: true,
          formStartedAt: pastStartMs,
        }),
      });
      assert.equal(noIdempRes.status, 400);

      // 2b. Honeypot terisi -> 400 BOT_DETECTED
      const botRes = await fetch(`${baseUrl}/api/public/surveys`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `m1-bot-${runSuffix}`,
        },
        body: JSON.stringify({
          isAnonymous: true,
          category: "A",
          answers: buildValidCategoryAAnswers(false),
          consentAccepted: true,
          honeypot: "http://spam.example.com",
          formStartedAt: pastStartMs,
        }),
      });
      assert.equal(botRes.status, 400);

      // 2c. Terlalu cepat (< 2 detik) -> 400 FORM_SUBMITTED_TOO_FAST
      const fastRes = await fetch(`${baseUrl}/api/public/surveys`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `m1-fast-${runSuffix}`,
        },
        body: JSON.stringify({
          isAnonymous: true,
          category: "A",
          answers: buildValidCategoryAAnswers(false),
          consentAccepted: true,
          formStartedAt: Date.now(),
        }),
      });
      assert.equal(fastRes.status, 400);

      // 2d. Skor kepuasan < 4 tanpa alasan -> 400 VALIDATION_ERROR
      const missingReasonAnswers = buildValidCategoryAAnswers(false);
      missingReasonAnswers[2] = { indicatorCode: "A3", importance: 5, satisfaction: 2 };
      const noReasonRes = await fetch(`${baseUrl}/api/public/surveys`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `m1-noreason-${runSuffix}`,
        },
        body: JSON.stringify({
          isAnonymous: true,
          category: "A",
          answers: missingReasonAnswers,
          consentAccepted: true,
          formStartedAt: pastStartMs,
        }),
      });
      assert.equal(noReasonRes.status, 400);

      // 3. Simpan cache CSI sementara untuk menguji invalidasi otomatis saat survei masuk
      await setCachedCsiSummary({ projectId: project.id }, calculateCsiSummary([]));

      // 4. Submit Survei Kategori A sukses (dengan 1 skor < 4 beralasan + QR visitCode)
      const surveyIdempKey = `m1-srv-${runSuffix}`;
      const surveyPayload = {
        isAnonymous: false,
        clientName: "Budi Responden Uji",
        clientInstitution: "PT KAI Commuter",
        category: "A",
        language: "id",
        answers: buildValidCategoryAAnswers(true),
        generalNotes: "Terima kasih atas pelayanan tim LRS.",
        consentAccepted: true,
        qrShortCode,
        visitCode,
        formStartedAt: pastStartMs,
      };

      const submitSurveyRes = await fetch(`${baseUrl}/api/public/surveys`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": surveyIdempKey,
        },
        body: JSON.stringify(surveyPayload),
      });
      assert.equal(submitSurveyRes.status, 201);
      const surveyBody = (await submitSurveyRes.json()) as {
        idempotentReplay: boolean;
        referenceNo: string;
        hasLowScore: boolean;
        projectName: string;
        submittedAtWib: string;
      };
      assert.equal(surveyBody.idempotentReplay, false);
      assert.equal(surveyBody.hasLowScore, true);
      assert.equal(surveyBody.projectName, project.name);
      assert.ok(surveyBody.submittedAtWib.endsWith("WIB"));
      createdRefNos.push(surveyBody.referenceNo);

      const savedSurvey = await prisma.surveyResponse.findUniqueOrThrow({
        where: { referenceNo: surveyBody.referenceNo },
        include: { answers: true },
      });
      createdSurveyIds.push(savedSurvey.id);
      assert.equal(savedSurvey.answers.length, 5);
      assert.equal(savedSurvey.projectId, project.id);

      // Verifikasi submitCount QR naik menjadi 1
      const qrAfterSubmit = await prisma.qrLink.findUniqueOrThrow({ where: { id: qrLink.id } });
      assert.equal(qrAfterSubmit.submitCount, 1);

      // Verifikasi cache CSI ter-invalidasi
      const cacheAfterSubmit = await getCachedCsiSummary({ projectId: project.id });
      assert.equal(cacheAfterSubmit, null, "CSI Redis cache MUST be invalidated after survey submit");

      // Verifikasi email_logs mencatat SURVEY_SUBMITTED & SURVEY_LOW_SCORE
      const surveyEmails = await prisma.emailLog.findMany({
        where: { referenceNo: surveyBody.referenceNo },
        select: { eventType: true },
      });
      const surveyEvents = new Set(surveyEmails.map((e) => e.eventType));
      assert.ok(surveyEvents.has("SURVEY_SUBMITTED"));
      assert.ok(surveyEvents.has("SURVEY_LOW_SCORE"));

      // 5. Kirim ulang dengan Idempotency-Key sama -> 200 idempotentReplay tanpa duplikasi
      const replaySurveyRes = await fetch(`${baseUrl}/api/public/surveys`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": surveyIdempKey,
        },
        body: JSON.stringify(surveyPayload),
      });
      assert.equal(replaySurveyRes.status, 200);
      const replaySurveyBody = (await replaySurveyRes.json()) as {
        idempotentReplay: boolean;
        referenceNo: string;
      };
      assert.equal(replaySurveyBody.idempotentReplay, true);
      assert.equal(replaySurveyBody.referenceNo, surveyBody.referenceNo);

      // 6. POST /api/public/complaints dengan multipart/form-data (JPG + PDF ke RustFS)
      const validJpgBuf = await sharp({
        create: { width: 64, height: 64, channels: 3, background: { r: 0, g: 59, b: 115 } },
      })
        .jpeg({ quality: 85 })
        .toBuffer();
      const validPdfBuf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n", "utf8");

      // 6a. Tolak file palsu (SVG menyamar sebagai .jpg) -> 415
      const badForm = new FormData();
      badForm.set("reporterName", "Pelapor Uji");
      badForm.set("reporterContact", "pelapor@kai.id");
      badForm.set("complaintType", "TEKNIS");
      badForm.set("urgency", "TINGGI");
      badForm.set("title", "Uji File Palsu Keluhan");
      badForm.set("description", "Uraian kendala pengujian file palsu minimal sepuluh karakter.");
      badForm.set("consentAccepted", "true");
      badForm.set("formStartedAt", String(pastStartMs));
      badForm.append(
        "attachments",
        new Blob(["<svg xmlns='http://www.w3.org/2000/svg'></svg>"], { type: "image/jpeg" }),
        "spoof.jpg",
      );

      const spoofRes = await fetch(`${baseUrl}/api/public/complaints`, {
        method: "POST",
        headers: { "Idempotency-Key": `m1-spoof-${runSuffix}` },
        body: badForm,
      });
      assert.equal(spoofRes.status, 415);

      // 6b. Tolak > 3 file -> 400
      const tooManyForm = new FormData();
      tooManyForm.set("reporterName", "Pelapor Uji");
      tooManyForm.set("reporterContact", "pelapor@kai.id");
      tooManyForm.set("complaintType", "TEKNIS");
      tooManyForm.set("urgency", "SEDANG");
      tooManyForm.set("title", "Uji Lebih Dari 3 Lampiran");
      tooManyForm.set("description", "Uraian kendala pengujian lebih dari tiga file lampiran.");
      tooManyForm.set("consentAccepted", "true");
      tooManyForm.set("formStartedAt", String(pastStartMs));
      for (let i = 0; i < 4; i += 1) {
        tooManyForm.append(
          "attachments",
          new Blob([new Uint8Array(validJpgBuf)], { type: "image/jpeg" }),
          `foto-${i + 1}.jpg`,
        );
      }
      const tooManyRes = await fetch(`${baseUrl}/api/public/complaints`, {
        method: "POST",
        headers: { "Idempotency-Key": `m1-many-${runSuffix}` },
        body: tooManyForm,
      });
      assert.equal(tooManyRes.status, 400);

      // 6c. Submit keluhan satu arah valid dengan 1 JPG + 1 PDF
      const complaintIdempKey = `m1-klh-${runSuffix}`;
      const buildValidComplaintForm = () => {
        const fd = new FormData();
        fd.set("reporterName", "Andi Pelapor Klien");
        fd.set("reporterCompany", "PT KAI Commuter");
        fd.set("reporterContact", "081299988877");
        fd.set("projectId", project.id);
        fd.set("complaintType", "TEKNIS");
        fd.set("urgency", "TINGGI");
        fd.set("title", "Gangguan Indikator Panel Sinyal Stasiun Uji");
        fd.set("description", "Indikator lampu panel berkedip intermiten sejak pukul 08.00 WIB.");
        fd.set("language", "id");
        fd.set("consentAccepted", "true");
        fd.set("formStartedAt", String(pastStartMs));
        fd.append("attachments", new Blob([new Uint8Array(validJpgBuf)], { type: "image/jpeg" }), "panel.jpg");
        fd.append("attachments", new Blob([new Uint8Array(validPdfBuf)], { type: "application/pdf" }), "berita-acara.pdf");
        return fd;
      };

      const submitKlhRes = await fetch(`${baseUrl}/api/public/complaints`, {
        method: "POST",
        headers: { "Idempotency-Key": complaintIdempKey },
        body: buildValidComplaintForm(),
      });
      assert.equal(submitKlhRes.status, 201);
      const klhBody = (await submitKlhRes.json()) as Record<string, unknown>;
      assert.equal(klhBody.idempotentReplay, false);
      assert.equal(klhBody.attachmentCount, 2);
      assert.equal(klhBody.projectName, project.name);
      // Pastikan keluhan satu arah TIDAK membocorkan ticketNo internal ke publik
      assert.equal("ticketNo" in klhBody, false, "One-way complaint MUST NOT expose internal ticketNo");

      const savedKlh = await prisma.complaint.findUniqueOrThrow({
        where: { idempotencyKey: complaintIdempKey },
        include: { attachments: true },
      });
      createdComplaintIds.push(savedKlh.id);
      createdRefNos.push(savedKlh.ticketNo);
      assert.equal(savedKlh.status, "OPEN");
      assert.equal(savedKlh.slaHours, 48);
      assert.equal(savedKlh.attachments.length, 2);
      for (const att of savedKlh.attachments) {
        uploadedS3Keys.push({ key: att.objectKey, bucket: att.storageBucket });
      }
      const slaDiffHours = Math.round(
        (savedKlh.slaDueAt.getTime() - savedKlh.submittedAt.getTime()) / (60 * 60 * 1000),
      );
      assert.equal(slaDiffHours, 48);

      // Verifikasi email_logs COMPLAINT_SUBMITTED
      const klhEmails = await prisma.emailLog.count({
        where: { referenceNo: savedKlh.ticketNo, eventType: "COMPLAINT_SUBMITTED" },
      });
      assert.ok(klhEmails >= 1);

      // 6d. Kirim ulang keluhan dengan Idempotency-Key sama -> 200 idempotentReplay tanpa upload/baris ganda
      const replayKlhRes = await fetch(`${baseUrl}/api/public/complaints`, {
        method: "POST",
        headers: { "Idempotency-Key": complaintIdempKey },
        body: buildValidComplaintForm(),
      });
      assert.equal(replayKlhRes.status, 200);
      const replayKlhBody = (await replayKlhRes.json()) as {
        idempotentReplay: boolean;
        attachmentCount: number;
      };
      assert.equal(replayKlhBody.idempotentReplay, true);
      assert.equal(replayKlhBody.attachmentCount, 2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
