import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import ExcelJS from "exceljs";
import { createApp } from "../app.js";
import { invalidateCsiCache } from "../core/csi-engine/index.js";
import { prisma } from "../core/prisma.js";
import { disconnectRedis } from "../core/redis.js";
import { deleteObject } from "../core/storage/index.js";

function extractCookies(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  return setCookies.map((c) => c.split(";")[0]).join("; ");
}

async function loginAs(baseUrl: string, identifier: string, password: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }),
  });
  assert.equal(res.status, 200, `Login gagal untuk ${identifier}: ${await res.clone().text()}`);
  return extractCookies(res);
}

describe("Fase 3 — E2E UAT & Security Matrix (5 Peran × 8 Modul)", () => {
  const createdUserIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdQrIds: string[] = [];
  const createdSurveyIds: string[] = [];
  const createdComplaintIds: string[] = [];
  const createdRecipientIds: string[] = [];
  const uploadedS3Objects: { bucket: string; key: string }[] = [];
  let runTag = "";

  after(async () => {
    try {
      for (const obj of uploadedS3Objects) {
        await deleteObject(obj.key, { bucket: obj.bucket }).catch(() => undefined);
      }
      if (createdComplaintIds.length > 0) {
        await prisma.complaint.deleteMany({ where: { id: { in: createdComplaintIds } } });
      }
      if (createdSurveyIds.length > 0) {
        await prisma.surveyResponse.deleteMany({ where: { id: { in: createdSurveyIds } } });
      }
      if (createdQrIds.length > 0) {
        await prisma.qrLink.deleteMany({ where: { id: { in: createdQrIds } } });
      }
      if (createdProjectIds.length > 0) {
        await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
      }
      if (createdRecipientIds.length > 0) {
        await prisma.emailLog.deleteMany({ where: { recipientId: { in: createdRecipientIds } } });
        await prisma.notificationRecipient.deleteMany({ where: { id: { in: createdRecipientIds } } });
      }
      if (runTag) {
        await prisma.emailLog.deleteMany({
          where: {
            OR: [
              { recipientEmail: { contains: runTag } },
              { payloadSummary: { contains: runTag } },
            ],
          },
        });
      }
      if (createdUserIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
        await prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      if (runTag) {
        await prisma.auditLog.deleteMany({
          where: {
            OR: [
              { targetRef: { contains: runTag } },
              { reason: { contains: runTag } },
            ],
          },
        });
      }
      await invalidateCsiCache();
    } finally {
      await disconnectRedis();
    }
  });

  it("verifies readiness probe, full 5-role × 8-module E2E UAT lifecycle, and strict RBAC + Audit Hard-Lock matrix", async () => {
    const app = createApp({
      authRouterOptions: {
        loginRateLimit: { maxRequests: 200, redisClient: null },
      },
      qrLinksRouterOptions: {
        resolveRateLimit: { maxRequests: 200, redisClient: null },
      },
      publicPortalRouterOptions: {
        contextRateLimit: { maxRequests: 200, redisClient: null },
        submitRateLimit: { maxRequests: 200, redisClient: null },
        minFillTime: { minSeconds: 1 },
      },
      settingsRouterOptions: {
        testEmailRateLimitMax: 100,
        useMemoryRateLimit: true,
      },
    });

    const server = await new Promise<import("node:http").Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;
    runTag = `uat3_${Date.now().toString(36)}`;

    try {
      // 0. Health & Readiness probes (MySQL + Redis)
      const liveRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(liveRes.status, 200);
      const readyRes = await fetch(`${baseUrl}/api/health/ready`);
      assert.equal(readyRes.status, 200, await readyRes.clone().text());
      const readyJson = (await readyRes.json()) as {
        status: string;
        checks: { mysql: string; redis: string };
      };
      assert.equal(readyJson.status, "ready");
      assert.equal(readyJson.checks.mysql, "ok");
      assert.equal(readyJson.checks.redis, "ok");

      // 1. SUPER_ADMIN login (seeded) & provision 3 peran operasional sementara via MOD-08
      const superEmail = (process.env.SEED_SUPER_ADMIN_EMAIL ?? "superadmin@lrs.co.id").trim();
      const superPass = process.env.SEED_SUPER_ADMIN_PASSWORD ?? "KawanLrs!2026";
      const superCookie = await loginAs(baseUrl, superEmail, superPass);

      const rolesRes = await fetch(`${baseUrl}/api/rbac/roles`, {
        headers: { Cookie: superCookie },
      });
      assert.equal(rolesRes.status, 200);
      const rolesJson = (await rolesRes.json()) as { items: { id: string; code: string }[] };
      const roleIdByCode = new Map(rolesJson.items.map((r) => [r.code, r.id]));

      const createUserViaApi = async (roleCode: string, prefix: string) => {
        const email = `${prefix}.${runTag}@lrs.co.id`;
        const username = `${prefix}_${runTag}`;
        const password = "UatPassword!2026";
        const res = await fetch(`${baseUrl}/api/rbac/users`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: superCookie },
          body: JSON.stringify({
            username,
            email,
            fullName: `UAT ${roleCode} ${runTag}`,
            password,
            roleId: roleIdByCode.get(roleCode),
            isActive: true,
          }),
        });
        assert.equal(res.status, 201, `Create user ${roleCode} gagal: ${await res.clone().text()}`);
        const created = (await res.json()) as { id: string };
        createdUserIds.push(created.id);
        const cookie = await loginAs(baseUrl, email, password);
        return { id: created.id, email, cookie };
      };

      const sisman = await createUserViaApi("ADMIN_SISMAN", "sisman");
      const pic = await createUserViaApi("PIC_PROYEK_AM", "pic");
      const viewer = await createUserViaApi("VIEWER_MANAJEMEN", "viewer");

      // 2. ADMIN_SISMAN membuat proyek aktif (MOD-06) & penerima notifikasi aktif (MOD-07)
      const projCode = `CTR-UAT-${runTag.toUpperCase()}`;
      const projRes = await fetch(`${baseUrl}/api/master-data/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sisman.cookie },
        body: JSON.stringify({
          code: projCode,
          name: `Proyek UAT Persinyalan ${runTag}`,
          clientName: "PT KAI Persero UAT",
          contractNumber: projCode,
          targetRespondentCount: 5,
          status: "ACTIVE",
        }),
      });
      assert.equal(projRes.status, 201, await projRes.clone().text());
      const project = (await projRes.json()) as { id: string; code: string; name: string };
      createdProjectIds.push(project.id);

      const recipRes = await fetch(`${baseUrl}/api/settings/recipients`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sisman.cookie },
        body: JSON.stringify({
          name: `Penerima UAT ${runTag}`,
          email: `notif.${runTag}@lrs.co.id`,
          isActive: true,
          notifySurvey: true,
          notifyLowScore: true,
          notifyComplaint: true,
        }),
      });
      assert.equal(recipRes.status, 201);
      const recip = (await recipRes.json()) as { id: string };
      createdRecipientIds.push(recip.id);

      // 3. PIC_PROYEK_AM membuat QR Proyek mode LOCKED Kategori B (MOD-05)
      const qrRes = await fetch(`${baseUrl}/api/qr-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: pic.cookie },
        body: JSON.stringify({
          title: `QR UAT Pelaksanaan ${runTag}`,
          type: "PROJECT",
          categoryMode: "LOCKED",
          lockedCategory: "B",
          projectId: project.id,
          expiryPreset: "7d",
        }),
      });
      assert.equal(qrRes.status, 201, await qrRes.clone().text());
      const qrLink = (await qrRes.json()) as { id: string; shortCode: string };
      createdQrIds.push(qrLink.id);

      // 4. Klien Publik (Zero-Login): resolve QR -> context (openCount tidak ganda) -> submit Survei B (<4)
      const resolveRes = await fetch(`${baseUrl}/api/qr-links/resolve/${qrLink.shortCode}`, {
        headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 14) Chrome/120.0" },
      });
      assert.equal(resolveRes.status, 200, await resolveRes.clone().text());
      const resolved = (await resolveRes.json()) as {
        visitCode: string;
        categoryMode: string;
        lockedCategory: string;
      };
      assert.equal(resolved.categoryMode, "LOCKED");
      assert.equal(resolved.lockedCategory, "B");

      const ctxRes = await fetch(`${baseUrl}/api/public/context?qr=${qrLink.shortCode}`);
      assert.equal(ctxRes.status, 200);

      const qrAfterContext = await prisma.qrLink.findUniqueOrThrow({ where: { id: qrLink.id } });
      assert.equal(qrAfterContext.openCount, 1, "GET /api/public/context tidak boleh menggandakan openCount");

      const categoryBAnswers = ["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9", "B10", "B11"].map(
        (code) =>
          code === "B1"
            ? {
                indicatorCode: code,
                importance: 5,
                satisfaction: 3,
                reason: `Jadwal pengiriman material proyek ${runTag} sempat terlambat 3 hari.`,
              }
            : { indicatorCode: code, importance: 5, satisfaction: 5 },
      );

      const surveySubmitRes = await fetch(`${baseUrl}/api/public/surveys`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `uat-srv-${randomUUID()}`,
        },
        body: JSON.stringify({
          isAnonymous: false,
          clientName: `Klien UAT ${runTag}`,
          clientInstitution: "PT KAI Persero UAT",
          projectId: project.id,
          category: "B",
          language: "id",
          answers: categoryBAnswers,
          generalNotes: `Masukan UAT ${runTag}`,
          consentAccepted: true,
          qrShortCode: qrLink.shortCode,
          visitCode: resolved.visitCode,
          honeypot: "",
          formStartedAt: Date.now() - 10_000,
        }),
      });
      assert.equal(surveySubmitRes.status, 201, await surveySubmitRes.clone().text());
      const surveyReceipt = (await surveySubmitRes.json()) as {
        referenceNo: string;
        hasLowScore: boolean;
      };
      assert.equal(surveyReceipt.hasLowScore, true);

      const savedSurvey = await prisma.surveyResponse.findUniqueOrThrow({
        where: { referenceNo: surveyReceipt.referenceNo },
      });
      createdSurveyIds.push(savedSurvey.id);

      const qrAfterSubmit = await prisma.qrLink.findUniqueOrThrow({ where: { id: qrLink.id } });
      assert.equal(qrAfterSubmit.submitCount, 1, "submitCount QR harus bertambah setelah survei dikirim");

      // Cek email_logs mencatat SURVEY_SUBMITTED & SURVEY_LOW_SCORE
      const surveyEmailLogs = await prisma.emailLog.findMany({
        where: { referenceNo: surveyReceipt.referenceNo },
        select: { eventType: true },
      });
      const eventSet = new Set(surveyEmailLogs.map((l) => l.eventType));
      assert.ok(eventSet.has("SURVEY_SUBMITTED"), "SURVEY_SUBMITTED harus tercatat di email_logs");
      assert.ok(eventSet.has("SURVEY_LOW_SCORE"), "SURVEY_LOW_SCORE harus tercatat di email_logs");

      // Cek Lonceng Notifikasi (MOD-07) menampilkan survei skor < 4
      const bellRes = await fetch(`${baseUrl}/api/settings/notifications/bell`, {
        headers: { Cookie: sisman.cookie },
      });
      assert.equal(bellRes.status, 200);
      const bellJson = (await bellRes.json()) as {
        unreadCount: number;
        items: { id: string; type: string; severity: string }[];
      };
      assert.ok(
        bellJson.items.some((i) => i.id === savedSurvey.id && i.type === "SURVEY" && i.severity === "WARNING"),
        "Survei skor < 4 harus muncul di Lonceng Notifikasi",
      );

      // 5. Klien Publik mengirim Keluhan Satu Arah berlampiran PDF -> ADMIN_SISMAN proses Kanban + RCA/CAPA + Pre-signed URL
      const minimalPdf = Buffer.from(
        "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n",
        "ascii",
      );
      const complaintForm = new FormData();
      complaintForm.set("reporterName", `Pelapor UAT ${runTag}`);
      complaintForm.set("reporterCompany", "PT KAI Persero UAT");
      complaintForm.set("reporterContact", "081211112222");
      complaintForm.set("projectId", project.id);
      complaintForm.set("complaintType", "TEKNIS");
      complaintForm.set("urgency", "TINGGI");
      complaintForm.set("title", `Kendala Relay UAT ${runTag}`);
      complaintForm.set("description", `Indikator jalur uji mengalami keterlambatan respon pada proyek ${runTag}.`);
      complaintForm.set("language", "id");
      complaintForm.set("consentAccepted", "true");
      complaintForm.set("honeypot", "");
      complaintForm.set("formStartedAt", String(Date.now() - 10_000));
      complaintForm.append(
        "attachments",
        new Blob([new Uint8Array(minimalPdf)], { type: "application/pdf" }),
        "laporan-uat.pdf",
      );

      const complaintSubmitRes = await fetch(`${baseUrl}/api/public/complaints`, {
        method: "POST",
        headers: { "Idempotency-Key": `uat-klh-${randomUUID()}` },
        body: complaintForm,
      });
      assert.equal(complaintSubmitRes.status, 201, await complaintSubmitRes.clone().text());

      // ADMIN_SISMAN cek di Kanban SLA
      const listCompRes = await fetch(
        `${baseUrl}/api/complaints?projectId=${encodeURIComponent(project.id)}`,
        { headers: { Cookie: sisman.cookie } },
      );
      assert.equal(listCompRes.status, 200);
      const listCompJson = (await listCompRes.json()) as {
        items: { id: string; ticketNo: string; attachmentCount: number }[];
      };
      assert.equal(listCompJson.items.length, 1);
      const complaintItem = listCompJson.items[0]!;
      createdComplaintIds.push(complaintItem.id);
      assert.match(complaintItem.ticketNo, /^KLH-/);
      assert.equal(complaintItem.attachmentCount, 1);

      const savedAtts = await prisma.complaintAttachment.findMany({
        where: { complaintId: complaintItem.id },
      });
      for (const att of savedAtts) {
        uploadedS3Objects.push({ bucket: att.storageBucket, key: att.objectKey });
      }

      // Guard RCA/CAPA: tutup ke RESOLVED tanpa RCA/CAPA -> 400
      const rejectResolve = await fetch(`${baseUrl}/api/complaints/${complaintItem.id}/workflow`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: sisman.cookie },
        body: JSON.stringify({ status: "RESOLVED" }),
      });
      assert.equal(rejectResolve.status, 400);

      // Isi RCA/CAPA & tutup ke RESOLVED
      const resolveComp = await fetch(`${baseUrl}/api/complaints/${complaintItem.id}/workflow`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: sisman.cookie },
        body: JSON.stringify({
          status: "RESOLVED",
          rootCauseAnalysis: "Kabel sensor relay kendor saat pengujian.",
          correctiveAction: "Pengencangan terminal & verifikasi sinyal.",
          preventiveAction: "Penambahan checklist torsi terminal.",
        }),
      });
      assert.equal(resolveComp.status, 200);
      const resolvedComp = (await resolveComp.json()) as {
        status: string;
        attachments: { id: string }[];
      };
      assert.equal(resolvedComp.status, "RESOLVED");

      // Unduh Pre-signed URL lampiran PDF
      const dlMetaRes = await fetch(
        `${baseUrl}/api/complaints/${complaintItem.id}/attachments/${resolvedComp.attachments[0]!.id}/download`,
        { headers: { Cookie: sisman.cookie } },
      );
      assert.equal(dlMetaRes.status, 200);
      const dlMeta = (await dlMetaRes.json()) as { downloadUrl: string };
      const dlRes = await fetch(dlMeta.downloadUrl);
      assert.equal(dlRes.status, 200);
      assert.ok((dlRes.headers.get("content-disposition") ?? "").includes("attachment"));

      // 6. VIEWER_MANAJEMEN membuka Dashboard CSI & mengekspor .xlsx + .pdf valid (MOD-02)
      const dashRes = await fetch(
        `${baseUrl}/api/analytics/dashboard?projectId=${encodeURIComponent(project.id)}`,
        { headers: { Cookie: viewer.cookie } },
      );
      assert.equal(dashRes.status, 200);
      const dashJson = (await dashRes.json()) as {
        kpi: { totalRespondents: number; csiTotalPct: number };
        matrix: { respondentCount: number; csiTotal: number };
      };
      assert.equal(dashJson.kpi.totalRespondents, 1);
      assert.equal(dashJson.matrix.respondentCount, 1);
      assert.ok(dashJson.kpi.csiTotalPct > 0);

      const xlsxRes = await fetch(
        `${baseUrl}/api/analytics/export?projectId=${encodeURIComponent(project.id)}&format=xlsx&scope=summary`,
        { headers: { Cookie: viewer.cookie } },
      );
      assert.equal(xlsxRes.status, 200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(Buffer.from(await xlsxRes.arrayBuffer()) as unknown as Parameters<typeof wb.xlsx.load>[0]);
      assert.ok(wb.worksheets.length >= 1);

      const pdfRes = await fetch(
        `${baseUrl}/api/analytics/export?projectId=${encodeURIComponent(project.id)}&format=pdf&scope=summary`,
        { headers: { Cookie: viewer.cookie } },
      );
      assert.equal(pdfRes.status, 200);
      const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
      assert.ok(pdfBuf.subarray(0, 5).toString("ascii").startsWith("%PDF-"));

      // 7. SUPER_ADMIN memeriksa Audit Trail Global (MOD-08)
      const auditRes = await fetch(`${baseUrl}/api/audit-logs?pageSize=50`, {
        headers: { Cookie: superCookie },
      });
      assert.equal(auditRes.status, 200);
      const auditJson = (await auditRes.json()) as { items: { module: string; action: string }[] };
      const actions = new Set(auditJson.items.map((a) => a.action));
      assert.ok(actions.has("UPDATE_COMPLAINT_WORKFLOW"), "Audit Trail harus mencatat workflow keluhan");

      // =========================================================================
      // 8. AUDIT MATRIKS KEAMANAN RBAC (5 PERAN + AUDIT HARD-LOCK)
      // =========================================================================

      // 8A. Anonim (tanpa sesi) -> 401 di seluruh endpoint internal
      const anonEndpoints = [
        "/api/rbac/roles",
        "/api/audit-logs",
        "/api/master-data/projects",
        "/api/surveys",
        "/api/analytics/dashboard",
        "/api/complaints",
        "/api/settings",
        "/api/qr-links",
      ];
      for (const ep of anonEndpoints) {
        const res = await fetch(`${baseUrl}${ep}`);
        assert.equal(res.status, 401, `Anonim harus ditolak 401 pada ${ep}`);
      }
      const anonDeleteSurvey = await fetch(`${baseUrl}/api/surveys/${savedSurvey.id}`, {
        method: "DELETE",
      });
      assert.equal(anonDeleteSurvey.status, 401, "Anonim DELETE survei harus 401");

      // 8B. PIC_PROYEK_AM: boleh progres proyek, ditolak 403 di hapus QR / edit survei / kelola keluhan / settings / rbac
      const picProgress = await fetch(`${baseUrl}/api/surveys/project-progress`, {
        headers: { Cookie: pic.cookie },
      });
      assert.equal(picProgress.status, 200);

      assert.equal(
        (await fetch(`${baseUrl}/api/qr-links/${qrLink.id}`, { method: "DELETE", headers: { Cookie: pic.cookie } })).status,
        403,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/surveys/${savedSurvey.id}/metadata`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Cookie: pic.cookie },
            body: JSON.stringify({ clientInstitution: "Tidak Berizin" }),
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/complaints/${complaintItem.id}/workflow`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Cookie: pic.cookie },
            body: JSON.stringify({ status: "IN_PROGRESS" }),
          })
        ).status,
        403,
      );
      assert.equal((await fetch(`${baseUrl}/api/settings`, { headers: { Cookie: pic.cookie } })).status, 403);
      assert.equal((await fetch(`${baseUrl}/api/rbac/roles`, { headers: { Cookie: pic.cookie } })).status, 403);

      // 8C. VIEWER_MANAJEMEN: ditolak 403 di ubah master data, import Excel, hapus keluhan, settings, rbac
      assert.equal(
        (
          await fetch(`${baseUrl}/api/master-data/projects`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Cookie: viewer.cookie },
            body: JSON.stringify({ code: "NOPE", name: "Nope", clientName: "Nope" }),
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/surveys/import/preview`, {
            method: "POST",
            headers: { Cookie: viewer.cookie },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/complaints/${complaintItem.id}`, {
            method: "DELETE",
            headers: { Cookie: viewer.cookie },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/settings`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Cookie: viewer.cookie },
            body: JSON.stringify({ csiTargetPct: 90 }),
          })
        ).status,
        403,
      );
      assert.equal((await fetch(`${baseUrl}/api/rbac/roles`, { headers: { Cookie: viewer.cookie } })).status, 403);

      // 8D. ADMIN_SISMAN: ditolak 403 di RBAC & Audit Trail Global
      assert.equal((await fetch(`${baseUrl}/api/rbac/users`, { headers: { Cookie: sisman.cookie } })).status, 403);
      assert.equal((await fetch(`${baseUrl}/api/rbac/roles`, { headers: { Cookie: sisman.cookie } })).status, 403);
      assert.equal((await fetch(`${baseUrl}/api/audit-logs`, { headers: { Cookie: sisman.cookie } })).status, 403);

      // 8E. Audit Hard-Lock: SEMUA peran (termasuk SUPER_ADMIN) ditolak 403 AUDIT_HARD_LOCKED pada DELETE survei
      for (const [roleName, cookie] of [
        ["SUPER_ADMIN", superCookie],
        ["ADMIN_SISMAN", sisman.cookie],
        ["PIC_PROYEK_AM", pic.cookie],
        ["VIEWER_MANAJEMEN", viewer.cookie],
      ] as const) {
        const delRes = await fetch(`${baseUrl}/api/surveys/${savedSurvey.id}`, {
          method: "DELETE",
          headers: { Cookie: cookie },
        });
        assert.equal(delRes.status, 403, `${roleName} wajib ditolak 403 pada DELETE survei`);
        const body = (await delRes.json()) as { error: string };
        assert.equal(body.error, "AUDIT_HARD_LOCKED");
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
