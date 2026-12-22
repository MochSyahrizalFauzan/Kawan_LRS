import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { ComplaintSource, SurveySource } from "@prisma/client";
import ExcelJS from "exceljs";
import sharp from "sharp";
import { createApp } from "../../app.js";
import { hashPassword } from "../../core/auth-security/index.js";
import { prisma } from "../../core/prisma.js";
import { disconnectRedis } from "../../core/redis.js";
import { ComplaintsService } from "./complaints.service.js";

async function startTestServer() {
  const app = createApp({
    authRouterOptions: {
      loginRateLimit: {
        maxRequests: 100,
        redisClient: null,
      },
    },
  });
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return {
    server,
    baseUrl: `http://127.0.0.1:${address.port}`,
  };
}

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
  assert.equal(res.status, 200, `Login gagal untuk ${identifier}: ${await res.text()}`);
  return extractCookies(res);
}

describe("MOD-04 (complaints) — Unit & Live MySQL + Redis + RustFS Integration", () => {
  const createdUserIds: string[] = [];
  const createdComplaintIds: string[] = [];
  const createdSurveyIds: string[] = [];
  const createdBatchIds: string[] = [];

  after(async () => {
    if (createdComplaintIds.length > 0) {
      await prisma.complaint.deleteMany({ where: { id: { in: createdComplaintIds } } });
    }
    if (createdBatchIds.length > 0) {
      await prisma.complaint.deleteMany({ where: { importBatchId: { in: createdBatchIds } } });
      await prisma.importBatch.deleteMany({ where: { id: { in: createdBatchIds } } });
    }
    if (createdSurveyIds.length > 0) {
      await prisma.surveyResponse.deleteMany({ where: { id: { in: createdSurveyIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await disconnectRedis();
  });

  it("exposes active CSR service metadata", () => {
    const service = new ComplaintsService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-04",
      status: "active",
    });
  });

  it("enforces manual complaint + RustFS Pre-signed URL, Kanban/RCA-CAPA workflow + revision, isolated import/rollback, and export guards", async () => {
    const { server, baseUrl } = await startTestServer();
    const tag = Date.now().toString(36);

    try {
      const sismanRole = await prisma.role.findUniqueOrThrow({ where: { code: "ADMIN_SISMAN" } });
      const viewerRole = await prisma.role.findUniqueOrThrow({ where: { code: "VIEWER_MANAJEMEN" } });
      const project = await prisma.project.findFirstOrThrow({
        where: { status: "ACTIVE" },
        orderBy: { code: "asc" },
      });
      const personnel = await prisma.personnel.findFirstOrThrow({
        where: { isActive: true },
        orderBy: { employeeCode: "asc" },
      });

      const passwordHash = await hashPassword("Mod04Test!2026");
      const sismanUser = await prisma.user.create({
        data: {
          fullName: "Admin SisMan Test MOD04",
          username: `sisman_m04_${tag}`,
          email: `sisman_m04_${tag}@lrs.co.id`,
          passwordHash,
          roleId: sismanRole.id,
          isActive: true,
        },
      });
      createdUserIds.push(sismanUser.id);

      const viewerUser = await prisma.user.create({
        data: {
          fullName: "Viewer Test MOD04",
          username: `viewer_m04_${tag}`,
          email: `viewer_m04_${tag}@lrs.co.id`,
          passwordHash,
          roleId: viewerRole.id,
          isActive: true,
        },
      });
      createdUserIds.push(viewerUser.id);

      // Survei sentinel untuk memastikan rollback batch keluhan tidak pernah menyentuh survey_responses
      const sentinelSurvey = await prisma.surveyResponse.create({
        data: {
          referenceNo: `SRV-SENTINEL-${tag}`,
          source: SurveySource.PUBLIC_GENERAL,
          category: "A",
          language: "id",
          projectId: project.id,
          projectCodeSnapshot: project.code,
          projectNameSnapshot: project.name,
          clientName: "Sentinel Survei MOD04",
          submittedAt: new Date("2026-03-10T04:00:00.000Z"),
          periodYear: 2026,
          periodMonth: 3,
          hasLowScore: false,
        },
      });
      createdSurveyIds.push(sentinelSurvey.id);

      const sismanCookie = await loginAs(baseUrl, sismanUser.email, "Mod04Test!2026");
      const viewerCookie = await loginAs(baseUrl, viewerUser.email, "Mod04Test!2026");

      // 1. Viewer tidak punya complaint.create -> 403
      const forbiddenCreate = await fetch(`${baseUrl}/api/complaints`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: viewerCookie },
        body: JSON.stringify({
          reporterName: "Pelapor Uji",
          complaintType: "TEKNIS",
          title: "Judul uji tidak berizin",
          description: "Uraian keluhan uji minimal sepuluh karakter.",
        }),
      });
      assert.equal(forbiddenCreate.status, 403);

      // 2. Input keluhan manual berlampiran JPG ke RustFS
      const sampleJpg = await sharp({
        create: { width: 120, height: 80, channels: 3, background: { r: 0, g: 59, b: 115 } },
      })
        .jpeg({ quality: 80 })
        .toBuffer();

      const createForm = new FormData();
      createForm.set("reporterName", "Ahmad Fauzi (WA)");
      createForm.set("reporterCompany", "PT KAI Persero");
      createForm.set("reporterContact", "081200001234");
      createForm.set("projectId", project.id);
      createForm.set("complaintType", "TEKNIS");
      createForm.set("urgency", "TINGGI");
      createForm.set("title", `=CMD|Gangguan modul sinyal uji ${tag}`);
      createForm.set("description", "Indikator wesel pada stasiun uji sempat delay saat pengujian malam hari.");
      createForm.set("assignedPersonnelId", personnel.id);
      createForm.append(
        "attachments",
        new Blob([new Uint8Array(sampleJpg)], { type: "image/jpeg" }),
        "bukti-lapangan.jpg",
      );

      const createRes = await fetch(`${baseUrl}/api/complaints`, {
        method: "POST",
        headers: { Cookie: sismanCookie },
        body: createForm,
      });
      assert.equal(createRes.status, 201, await createRes.clone().text());
      const created = (await createRes.json()) as {
        id: string;
        ticketNo: string;
        source: string;
        status: string;
        picName: string | null;
        attachments: { id: string; originalName: string }[];
        timelineNotes: { action: string }[];
      };
      createdComplaintIds.push(created.id);
      assert.match(created.ticketNo, /^KLH-\d{8}-[0-9A-F]{6}$/);
      assert.equal(created.source, ComplaintSource.MANUAL_ADMIN);
      assert.equal(created.status, "OPEN");
      assert.equal(created.picName, personnel.name);
      assert.equal(created.attachments.length, 1);
      assert.equal(created.timelineNotes.length, 1);

      // 3. Pre-signed download URL lampiran (Content-Disposition: attachment)
      const downloadMetaRes = await fetch(
        `${baseUrl}/api/complaints/${created.id}/attachments/${created.attachments[0]!.id}/download`,
        { headers: { Cookie: sismanCookie } },
      );
      assert.equal(downloadMetaRes.status, 200);
      const downloadMeta = (await downloadMetaRes.json()) as { downloadUrl: string };
      assert.ok(downloadMeta.downloadUrl.includes("response-content-disposition"));
      const fileFetch = await fetch(downloadMeta.downloadUrl);
      assert.equal(fileFetch.status, 200);
      assert.ok((fileFetch.headers.get("content-disposition") ?? "").includes("attachment"));

      // 4. Workflow guard: pindah ke RESOLVED tanpa RCA/CAPA -> 400 RCA_CAPA_REQUIRED
      const failResolveRes = await fetch(`${baseUrl}/api/complaints/${created.id}/workflow`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ status: "RESOLVED" }),
      });
      assert.equal(failResolveRes.status, 400);
      const failResolveBody = (await failResolveRes.json()) as { error: string };
      assert.equal(failResolveBody.error, "RCA_CAPA_REQUIRED");

      // 5. Workflow: OPEN -> IN_PROGRESS -> RESOLVED (dengan RCA & CAPA) -> Revisi IN_PROGRESS
      const inProgRes = await fetch(`${baseUrl}/api/complaints/${created.id}/workflow`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({
          status: "IN_PROGRESS",
          timelineNote: "Tim lapangan mulai inspeksi kabinet relay.",
        }),
      });
      assert.equal(inProgRes.status, 200);

      const resolvedRes = await fetch(`${baseUrl}/api/complaints/${created.id}/workflow`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({
          status: "RESOLVED",
          rootCauseAnalysis: "Konektor relay longgar akibat getaran rel.",
          correctiveAction: "Pengencangan konektor dan kalibrasi ulang.",
          preventiveAction: "Inspeksi berkala setiap 3 bulan.",
        }),
      });
      assert.equal(resolvedRes.status, 200);
      const resolvedBody = (await resolvedRes.json()) as {
        status: string;
        resolvedAtWib: string | null;
        sla: { state: string };
      };
      assert.equal(resolvedBody.status, "RESOLVED");
      assert.ok(resolvedBody.resolvedAtWib);
      assert.equal(resolvedBody.sla.state, "MET");

      const reopenRes = await fetch(`${baseUrl}/api/complaints/${created.id}/workflow`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({
          status: "IN_PROGRESS",
          timelineNote: "Revisi ulang untuk verifikasi akhir klien.",
        }),
      });
      assert.equal(reopenRes.status, 200);
      const reopenBody = (await reopenRes.json()) as {
        status: string;
        resolvedAtWib: string | null;
        timelineNotes: { action: string }[];
      };
      assert.equal(reopenBody.status, "IN_PROGRESS");
      assert.equal(reopenBody.resolvedAtWib, null);
      assert.ok(reopenBody.timelineNotes.some((t) => t.action === "REOPEN_REVISION"));

      // 6. Ekspor CSV (anti Formula Injection) + 404 EMPTY_EXPORT_DATA untuk periode kosong
      const emptyExportRes = await fetch(
        `${baseUrl}/api/complaints/export?format=xlsx&fromYear=2020&toYear=2020`,
        { headers: { Cookie: sismanCookie } },
      );
      assert.equal(emptyExportRes.status, 404);
      const emptyExportJson = (await emptyExportRes.json()) as { error: string };
      assert.equal(emptyExportJson.error, "EMPTY_EXPORT_DATA");

      const csvExportRes = await fetch(
        `${baseUrl}/api/complaints/export?format=csv&search=${encodeURIComponent(created.ticketNo)}`,
        { headers: { Cookie: sismanCookie } },
      );
      assert.equal(csvExportRes.status, 200);
      const csvText = await csvExportRes.text();
      assert.ok(csvText.includes(created.ticketNo));

      const xlsxExportRes = await fetch(
        `${baseUrl}/api/complaints/export?format=xlsx&search=${encodeURIComponent(created.ticketNo)}`,
        { headers: { Cookie: sismanCookie } },
      );
      assert.equal(xlsxExportRes.status, 200);
      const xlsxBuf = Buffer.from(await xlsxExportRes.arrayBuffer());
      const wbCheck = new ExcelJS.Workbook();
      await wbCheck.xlsx.load(xlsxBuf as unknown as Parameters<typeof wbCheck.xlsx.load>[0]);
      assert.ok(wbCheck.worksheets.length >= 1);

      // 7. Import Template, tolak .xls biner lama, Preview -> Commit (APPEND & REPLACE) -> Rollback terisolasi
      const tplRes = await fetch(`${baseUrl}/api/complaints/import/template`, {
        headers: { Cookie: sismanCookie },
      });
      assert.equal(tplRes.status, 200);

      const legacyXlsForm = new FormData();
      legacyXlsForm.set(
        "file",
        new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])], {
          type: "application/vnd.ms-excel",
        }),
        "lama.xls",
      );
      const xlsRes = await fetch(`${baseUrl}/api/complaints/import/preview`, {
        method: "POST",
        headers: { Cookie: sismanCookie },
        body: legacyXlsForm,
      });
      assert.equal(xlsRes.status, 400);

      const csvContent = [
        "Tanggal Keluhan,Kode Proyek,Nama Proyek,Jenis Keluhan,Uraian Keluhan,Status Keluhan,Urgensi,PIC",
        `2026-04-02,${project.code},"${project.name}",Teknis,"Keluhan impor uji 1 ${tag}",Open,Tinggi,"${personnel.name}"`,
        `2026-04-05,${project.code},"${project.name}",Non Teknis,"Keluhan impor uji 2 ${tag}",Close,Sedang,"${personnel.name}"`,
      ].join("\n");

      const previewForm = new FormData();
      previewForm.set("mode", "APPEND");
      previewForm.set("file", new Blob([csvContent], { type: "text/csv" }), "keluhan-uji.csv");
      const previewRes = await fetch(`${baseUrl}/api/complaints/import/preview`, {
        method: "POST",
        headers: { Cookie: sismanCookie },
        body: previewForm,
      });
      assert.equal(previewRes.status, 200, await previewRes.clone().text());
      const previewJson = (await previewRes.json()) as {
        previewToken: string;
        validCount: number;
      };
      assert.equal(previewJson.validCount, 2);

      const commitRes = await fetch(`${baseUrl}/api/complaints/import/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ previewToken: previewJson.previewToken, mode: "APPEND" }),
      });
      assert.equal(commitRes.status, 201, await commitRes.clone().text());
      const commitJson = (await commitRes.json()) as {
        batchId: string;
        batchCode: string;
        importedCount: number;
      };
      createdBatchIds.push(commitJson.batchId);
      assert.ok(commitJson.batchCode.startsWith("IMP-KLH-"));
      assert.equal(commitJson.importedCount, 2);

      // Uji REPLACE melindungi keluhan manual (created.id tetap ada!)
      const replacePreviewForm = new FormData();
      replacePreviewForm.set("mode", "REPLACE");
      replacePreviewForm.set("file", new Blob([csvContent], { type: "text/csv" }), "keluhan-replace.csv");
      const replacePrevRes = await fetch(`${baseUrl}/api/complaints/import/preview`, {
        method: "POST",
        headers: { Cookie: sismanCookie },
        body: replacePreviewForm,
      });
      assert.equal(replacePrevRes.status, 200);
      const replacePrevJson = (await replacePrevRes.json()) as {
        previewToken: string;
        validCount: number;
      };
      assert.equal(replacePrevJson.validCount, 2);

      const replaceCommitRes = await fetch(`${baseUrl}/api/complaints/import/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ previewToken: replacePrevJson.previewToken, mode: "REPLACE" }),
      });
      assert.equal(replaceCommitRes.status, 201);
      const replaceCommitJson = (await replaceCommitRes.json()) as {
        batchId: string;
        replacedRecordCount: number;
      };
      createdBatchIds.push(replaceCommitJson.batchId);
      assert.equal(replaceCommitJson.replacedRecordCount, 2);

      // Keluhan manual tetap utuh
      const stillManual = await prisma.complaint.findUnique({ where: { id: created.id } });
      assert.ok(stillManual, "Mode REPLACE tidak boleh menghapus keluhan manual/organik");

      // Rollback 1-Klik terisolasi -> hanya hapus keluhan batch, survei sentinel tetap utuh!
      const rollbackRes = await fetch(
        `${baseUrl}/api/complaints/import/batches/${replaceCommitJson.batchId}/rollback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Cookie: sismanCookie },
          body: JSON.stringify({ reason: "Uji isolasi rollback batch keluhan MOD-04" }),
        },
      );
      assert.equal(rollbackRes.status, 200);
      const rollbackJson = (await rollbackRes.json()) as { deletedRecordCount: number };
      assert.equal(rollbackJson.deletedRecordCount, 2);

      const sentinelStillThere = await prisma.surveyResponse.findUnique({
        where: { id: sentinelSurvey.id },
      });
      assert.ok(sentinelStillThere, "Rollback keluhan TIDAK BOLEH menyentuh survey_responses");

      // 8. Hapus tiket keluhan manual -> DB terhapus + objek S3 dibersihkan
      const deleteRes = await fetch(`${baseUrl}/api/complaints/${created.id}`, {
        method: "DELETE",
        headers: { Cookie: sismanCookie },
      });
      assert.equal(deleteRes.status, 200);
      const deleteJson = (await deleteRes.json()) as { deletedAttachmentCount: number };
      assert.equal(deleteJson.deletedAttachmentCount, 1);

      const afterDeleteUrl = await fetch(downloadMeta.downloadUrl);
      assert.equal(afterDeleteUrl.status, 404, "Objek S3 lampiran harus ikut terhapus");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
