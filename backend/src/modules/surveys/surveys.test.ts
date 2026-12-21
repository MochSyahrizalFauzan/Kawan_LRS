import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import { createApp } from "../../app.js";
import { hashPassword } from "../../core/auth-security/index.js";
import {
  calculateCsiSummary,
  getCachedCsiSummary,
  setCachedCsiSummary,
} from "../../core/csi-engine/index.js";
import { prisma } from "../../core/prisma.js";
import { disconnectRedis } from "../../core/redis.js";
import { SurveysService } from "./surveys.service.js";

function extractCookieHeader(setCookieHeaders: string[]): string {
  return setCookieHeaders
    .map((item) => item.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

describe("MOD-03 (surveys) — Unit & Live MySQL + Redis Integration", () => {
  const createdSurveyIds: string[] = [];
  const createdComplaintIds: string[] = [];
  const createdBatchIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdUserIds: string[] = [];

  after(async () => {
    try {
      if (createdSurveyIds.length > 0) {
        await prisma.surveyResponse.deleteMany({ where: { id: { in: createdSurveyIds } } });
      }
      if (createdBatchIds.length > 0) {
        await prisma.surveyResponse.deleteMany({ where: { importBatchId: { in: createdBatchIds } } });
        await prisma.importBatch.deleteMany({ where: { id: { in: createdBatchIds } } });
      }
      if (createdComplaintIds.length > 0) {
        await prisma.complaint.deleteMany({ where: { id: { in: createdComplaintIds } } });
      }
      if (createdProjectIds.length > 0) {
        await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
      }
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { targetRef: { startsWith: "SRV-M3-" } },
            { module: "SURVEY", reason: { startsWith: "Uji rollback MOD-03" } },
          ],
        },
      });
    } finally {
      await disconnectRedis();
      await prisma.$disconnect();
    }
  });

  it("exposes CSR service metadata", () => {
    const service = new SurveysService();
    const meta = service.getModuleMetadata();
    assert.equal(meta.moduleCode, "MOD-03");
    assert.equal(meta.status, "active");
  });

  it("enforces list/low-score filter, metadata edit + CSI invalidation, Audit Hard-Lock 403/401, .xls rejection, and preview -> APPEND/REPLACE -> isolated rollback", async () => {
    const app = createApp({
      authRouterOptions: {
        loginRateLimit: { maxRequests: 100, windowMs: 60_000, redisClient: null },
      },
    });
    const server = app.listen(0);
    const runSuffix = Date.now().toString(36).slice(-5).toUpperCase();

    try {
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;

      // Buat user ADMIN_SISMAN & PIC_PROYEK_AM sementara
      const [sismanRole, picRole] = await Promise.all([
        prisma.role.findUniqueOrThrow({ where: { code: "ADMIN_SISMAN" } }),
        prisma.role.findUniqueOrThrow({ where: { code: "PIC_PROYEK_AM" } }),
      ]);

      const sismanEmail = `sisman.m3.${runSuffix.toLowerCase()}@lrs.co.id`;
      const picEmail = `pic.m3.${runSuffix.toLowerCase()}@lrs.co.id`;
      const pass = "TestMod03!2026";

      const [sismanUser, picUser] = await Promise.all([
        prisma.user.create({
          data: {
            username: `sisman_m3_${runSuffix.toLowerCase()}`,
            email: sismanEmail,
            fullName: "Admin SisMan Uji MOD-03",
            passwordHash: hashPassword(pass),
            roleId: sismanRole.id,
            isActive: true,
          },
        }),
        prisma.user.create({
          data: {
            username: `pic_m3_${runSuffix.toLowerCase()}`,
            email: picEmail,
            fullName: "PIC Proyek Uji MOD-03",
            passwordHash: hashPassword(pass),
            roleId: picRole.id,
            isActive: true,
          },
        }),
      ]);
      createdUserIds.push(sismanUser.id, picUser.id);

      const [sismanLogin, picLogin] = await Promise.all([
        fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: sismanEmail, password: pass }),
        }),
        fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: picEmail, password: pass }),
        }),
      ]);
      assert.equal(sismanLogin.status, 200);
      assert.equal(picLogin.status, 200);
      const sismanCookie = extractCookieHeader(sismanLogin.headers.getSetCookie());
      const picCookie = extractCookieHeader(picLogin.headers.getSetCookie());

      // Seed 1 proyek aktif + 1 survei organik (low score) + 1 keluhan organik (untuk uji isolasi rollback)
      const project = await prisma.project.create({
        data: {
          code: `TST-M3-PRJ-${runSuffix}`,
          name: `Proyek Uji MOD-03 ${runSuffix}`,
          clientName: "PT KAI Persero",
          targetRespondentCount: 5,
          status: "ACTIVE",
        },
      });
      createdProjectIds.push(project.id);

      const organicSurvey = await prisma.surveyResponse.create({
        data: {
          referenceNo: `SRV-M3-ORG-${runSuffix}`,
          source: "PUBLIC_GENERAL",
          category: "A",
          language: "id",
          projectId: project.id,
          projectCodeSnapshot: project.code,
          projectNameSnapshot: project.name,
          clientName: "Responden Organik MOD-03",
          hasLowScore: true,
          periodYear: 2026,
          periodMonth: 11,
          answers: {
            create: [
              { category: "A", indicatorCode: "A1", importanceScore: 5, satisfactionScore: 5 },
              { category: "A", indicatorCode: "A2", importanceScore: 5, satisfactionScore: 2, lowScoreReason: "Respon komunikasi awal terlalu lambat." },
            ],
          },
        },
      });
      createdSurveyIds.push(organicSurvey.id);

      const organicComplaint = await prisma.complaint.create({
        data: {
          ticketNo: `KLH-M3-ISO-${runSuffix}`,
          source: "PUBLIC_FORM",
          projectId: project.id,
          projectNameSnapshot: project.name,
          reporterName: "Pelapor Isolasi MOD-03",
          complaintType: "TEKNIS",
          title: "Keluhan Uji Isolasi Rollback",
          description: "Harus tetap utuh saat batch survei di-rollback.",
          slaDueAt: new Date(Date.now() + 48 * 3600 * 1000),
          periodYear: 2026,
          periodMonth: 11,
        },
      });
      createdComplaintIds.push(organicComplaint.id);

      // 1. Uji DELETE tanpa login -> 401; DELETE dengan sesi login -> 403 AUDIT_HARD_LOCKED
      const unauthDelete = await fetch(`${baseUrl}/api/surveys/${organicSurvey.id}`, { method: "DELETE" });
      assert.equal(unauthDelete.status, 401);

      const hardLockDelete = await fetch(`${baseUrl}/api/surveys/${organicSurvey.id}`, {
        method: "DELETE",
        headers: { Cookie: sismanCookie },
      });
      assert.equal(hardLockDelete.status, 403);
      const hardLockBody = (await hardLockDelete.json()) as { error: string };
      assert.equal(hardLockBody.error, "AUDIT_HARD_LOCKED");

      // 2. Uji rentang periode terbalik (from > to) -> 400
      const invertedRes = await fetch(
        `${baseUrl}/api/surveys?fromYear=2026&fromMonth=10&toYear=2026&toMonth=5`,
        { headers: { Cookie: sismanCookie } },
      );
      assert.equal(invertedRes.status, 400);

      // 3. List dengan onlyLowScore=true & detail 21/kategori indikator
      const listRes = await fetch(
        `${baseUrl}/api/surveys?projectId=${project.id}&onlyLowScore=true`,
        { headers: { Cookie: sismanCookie } },
      );
      assert.equal(listRes.status, 200);
      const listBody = (await listRes.json()) as {
        items: Array<{ id: string; hasLowScore: boolean; lowScoreItems: Array<{ indicatorCode: string }> }>;
      };
      assert.equal(listBody.items.length, 1);
      assert.equal(listBody.items[0]?.lowScoreItems[0]?.indicatorCode, "A2");

      const detailRes = await fetch(`${baseUrl}/api/surveys/${organicSurvey.id}`, {
        headers: { Cookie: sismanCookie },
      });
      assert.equal(detailRes.status, 200);
      const detailBody = (await detailRes.json()) as { answers: Array<{ indicatorCode: string }> };
      assert.equal(detailBody.answers.length, 2);

      // 4. PIC Proyek/AM diizinkan mengakses /project-progress (200), namun ditolak /import/batches (403)
      const picProgressRes = await fetch(`${baseUrl}/api/surveys/project-progress`, {
        headers: { Cookie: picCookie },
      });
      assert.equal(picProgressRes.status, 200);

      const picImportBlocked = await fetch(`${baseUrl}/api/surveys/import/batches`, {
        headers: { Cookie: picCookie },
      });
      assert.equal(picImportBlocked.status, 403);

      // 5. PATCH metadata + audit_logs + invalidasi cache Redis CSI
      await setCachedCsiSummary({ projectId: project.id }, calculateCsiSummary([]));
      const patchRes = await fetch(`${baseUrl}/api/surveys/${organicSurvey.id}/metadata`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({
          clientInstitution: "PT KAI Persero (Updated)",
          generalNotes: "Metadata diperbarui oleh Admin SisMan.",
        }),
      });
      assert.equal(patchRes.status, 200);
      const cachedAfterPatch = await getCachedCsiSummary({ projectId: project.id });
      assert.equal(cachedAfterPatch, null);

      const metaAuditCount = await prisma.auditLog.count({
        where: { module: "SURVEY", action: "SURVEY_METADATA_UPDATE", targetRef: organicSurvey.referenceNo },
      });
      assert.ok(metaAuditCount >= 1);

      // 6. Unduh template .xlsx & uji penolakan .xls biner lama (D0 CF 11 E0) -> 400
      const tplRes = await fetch(`${baseUrl}/api/surveys/import/template`, {
        headers: { Cookie: sismanCookie },
      });
      assert.equal(tplRes.status, 200);
      const tplBuf = Buffer.from(await tplRes.arrayBuffer());
      assert.ok(tplBuf.length > 2000);

      const xlsForm = new FormData();
      xlsForm.append(
        "file",
        new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])], {
          type: "application/vnd.ms-excel",
        }),
        "legacy.xls",
      );
      const xlsRes = await fetch(`${baseUrl}/api/surveys/import/preview`, {
        method: "POST",
        headers: { Cookie: sismanCookie },
        body: xlsForm,
      });
      assert.equal(xlsRes.status, 400);

      // 7. Preview CSV valid -> Commit APPEND -> Preview REPLACE (tidak ter-skip oleh batch lama!) -> Commit REPLACE -> Rollback 1-klik
      const csvContent = [
        "Tanggal Survei,Kode Proyek,Nama Proyek,Kategori,Nama Responden,Instansi,Kpt A1,Kps A1,Kpt A2,Kps A2,Kpt A3,Kps A3,Kpt A4,Kps A4,Kpt A5,Kps A5",
        `2026-12-05,${project.code},${project.name},A,Responden Excel 1 ${runSuffix},PT KAI,5,5,5,4,4,4,5,5,5,4`,
        `2026-12-06,${project.code},${project.name},A,Responden Excel 2 ${runSuffix},PT KAI,5,4,4,4,5,5,4,4,5,5`,
      ].join("\n");

      const appendForm = new FormData();
      appendForm.set("mode", "APPEND");
      appendForm.append("file", new Blob([csvContent], { type: "text/csv" }), "survei-uji.csv");

      const previewRes1 = await fetch(`${baseUrl}/api/surveys/import/preview`, {
        method: "POST",
        headers: { Cookie: sismanCookie },
        body: appendForm,
      });
      assert.equal(previewRes1.status, 200);
      const preview1 = (await previewRes1.json()) as {
        previewToken: string;
        validCount: number;
        duplicateCount: number;
      };
      assert.equal(preview1.validCount, 2);
      assert.equal(preview1.duplicateCount, 0);

      const commitRes1 = await fetch(`${baseUrl}/api/surveys/import/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ previewToken: preview1.previewToken, mode: "APPEND" }),
      });
      assert.equal(commitRes1.status, 201);
      const commit1 = (await commitRes1.json()) as { batchId: string; importedCount: number };
      createdBatchIds.push(commit1.batchId);
      assert.equal(commit1.importedCount, 2);

      // Preview ulang file yang SAMA dengan mode REPLACE -> validCount tetap 2 (tidak ter-skip oleh batch Excel sebelumnya!)
      const replaceForm = new FormData();
      replaceForm.set("mode", "REPLACE");
      replaceForm.append("file", new Blob([csvContent], { type: "text/csv" }), "survei-uji-replace.csv");

      const previewRes2 = await fetch(`${baseUrl}/api/surveys/import/preview`, {
        method: "POST",
        headers: { Cookie: sismanCookie },
        body: replaceForm,
      });
      assert.equal(previewRes2.status, 200);
      const preview2 = (await previewRes2.json()) as { previewToken: string; validCount: number };
      assert.equal(preview2.validCount, 2);

      const commitRes2 = await fetch(`${baseUrl}/api/surveys/import/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ previewToken: preview2.previewToken, mode: "REPLACE" }),
      });
      assert.equal(commitRes2.status, 201);
      const commit2 = (await commitRes2.json()) as { batchId: string; importedCount: number };
      createdBatchIds.push(commit2.batchId);
      assert.equal(commit2.importedCount, 2);

      // Data organik publik wajib tetap utuh setelah REPLACE!
      const organicStillThere = await prisma.surveyResponse.findUnique({ where: { id: organicSurvey.id } });
      assert.ok(organicStillThere, "Organic survey MUST survive REPLACE mode");

      // Rollback 1-klik pada batch ke-2 -> hanya hapus 2 baris batch tsb, organik & complaints tetap utuh
      const rbRes = await fetch(`${baseUrl}/api/surveys/import/batches/${commit2.batchId}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ reason: `Uji rollback MOD-03 ${runSuffix}` }),
      });
      assert.equal(rbRes.status, 200);
      const rbBody = (await rbRes.json()) as { deletedRecordCount: number };
      assert.equal(rbBody.deletedRecordCount, 2);

      const complaintStillThere = await prisma.complaint.findUnique({ where: { id: organicComplaint.id } });
      assert.ok(complaintStillThere, "Complaints MUST remain untouched during SURVEY batch rollback");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
