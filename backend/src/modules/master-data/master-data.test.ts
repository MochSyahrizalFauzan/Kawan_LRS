import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import { createApp } from "../../app.js";
import { hashPassword } from "../../core/auth-security/index.js";
import { prisma } from "../../core/prisma.js";
import { MasterDataService } from "./master-data.service.js";

function extractCookieHeader(setCookieHeaders: string[]): string {
  return setCookieHeaders
    .map((item) => item.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

describe("MOD-06 (master-data) — Unit & Live MySQL Integration", () => {
  const createdProjectIds: string[] = [];
  const createdPersonnelIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdSurveyIds: string[] = [];

  after(async () => {
    try {
      if (createdSurveyIds.length > 0) {
        await prisma.surveyResponse.deleteMany({ where: { id: { in: createdSurveyIds } } });
      }
      if (createdProjectIds.length > 0) {
        await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
      }
      if (createdPersonnelIds.length > 0) {
        await prisma.personnel.deleteMany({ where: { id: { in: createdPersonnelIds } } });
      }
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      await prisma.auditLog.deleteMany({
        where: { targetRef: { startsWith: "TST-M6-" } },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  it("exposes CSR service metadata", () => {
    const service = new MasterDataService();
    const meta = service.getModuleMetadata();
    assert.equal(meta.moduleCode, "MOD-06");
    assert.equal(meta.status, "active");
  });

  it("enforces CRUD, RBAC read-only vs manage, 409 duplicates, Audit Hard-Lock PROJECT_HAS_SURVEYS, and Audit Trail", async () => {
    const app = createApp({
      authRouterOptions: {
        loginRateLimit: { maxRequests: 100, windowMs: 60_000, redisClient: null },
      },
    });
    const server = app.listen(0);

    const runSuffix = Date.now().toString(36).slice(-5).toUpperCase();
    const viewerEmail = `viewer.m6.${runSuffix.toLowerCase()}@lrs.co.id`;
    const viewerPass = "ViewerM6!2026";
    const superAdminEmail = process.env.SEED_SUPER_ADMIN_EMAIL ?? "superadmin@lrs.co.id";
    const superAdminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD ?? "KawanLrs!2026";

    try {
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;

      // Buat user VIEWER_MANAJEMEN sementara untuk uji RBAC read-only
      const viewerRole = await prisma.role.findUniqueOrThrow({ where: { code: "VIEWER_MANAJEMEN" } });
      const viewerUser = await prisma.user.create({
        data: {
          username: `viewer_m6_${runSuffix.toLowerCase()}`,
          email: viewerEmail,
          fullName: "Viewer Uji MOD-06",
          passwordHash: hashPassword(viewerPass),
          roleId: viewerRole.id,
          isActive: true,
        },
      });
      createdUserIds.push(viewerUser.id);

      // 1. Login Super Admin & Viewer
      const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: superAdminEmail, password: superAdminPassword }),
      });
      assert.equal(adminLogin.status, 200);
      const adminCookie = extractCookieHeader(adminLogin.headers.getSetCookie());

      const viewerLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: viewerEmail, password: viewerPass }),
      });
      assert.equal(viewerLogin.status, 200);
      const viewerCookie = extractCookieHeader(viewerLogin.headers.getSetCookie());

      // 2. Unauthenticated ditolak 401
      const unauthRes = await fetch(`${baseUrl}/api/master-data/projects`);
      assert.equal(unauthRes.status, 401);

      // 3. Viewer Manajemen bisa GET (master.view), namun ditolak 403 saat POST (master.manage)
      const viewerGetProjects = await fetch(`${baseUrl}/api/master-data/projects?activeOnly=true`, {
        headers: { Cookie: viewerCookie },
      });
      assert.equal(viewerGetProjects.status, 200);
      const viewerListBody = (await viewerGetProjects.json()) as { items: Array<{ status: string }> };
      assert.ok(viewerListBody.items.every((p) => p.status === "ACTIVE"));

      const viewerCreateBlocked = await fetch(`${baseUrl}/api/master-data/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: viewerCookie },
        body: JSON.stringify({
          code: `TST-M6-BLK-${runSuffix}`,
          name: "Proyek Tidak Diizinkan",
          clientName: "PT Klien",
        }),
      });
      assert.equal(viewerCreateBlocked.status, 403);

      // 4. Super Admin membuat proyek baru
      const projCode = `TST-M6-PRJ-${runSuffix}`;
      const createProjRes = await fetch(`${baseUrl}/api/master-data/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          code: projCode,
          name: "Proyek Uji Persinyalan MOD-06",
          clientName: "PT KAI Persero",
          contractNumber: `CTR-${projCode}`,
          targetRespondentCount: 12,
          status: "ACTIVE",
        }),
      });
      assert.equal(createProjRes.status, 201);
      const createdProj = (await createProjRes.json()) as { id: string; code: string; status: string };
      createdProjectIds.push(createdProj.id);
      assert.equal(createdProj.code, projCode);

      // 5. Duplikasi kode proyek ditolak 409
      const dupProjRes = await fetch(`${baseUrl}/api/master-data/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          code: projCode.toLowerCase(),
          name: "Proyek Duplikat",
          clientName: "PT Klien",
        }),
      });
      assert.equal(dupProjRes.status, 409);

      // 6. Update proyek
      const updateProjRes = await fetch(`${baseUrl}/api/master-data/projects/${createdProj.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ targetRespondentCount: 15, status: "COMPLETED" }),
      });
      assert.equal(updateProjRes.status, 200);
      const updatedProj = (await updateProjRes.json()) as { targetRespondentCount: number; status: string };
      assert.equal(updatedProj.targetRespondentCount, 15);
      assert.equal(updatedProj.status, "COMPLETED");

      // 7. Uji Audit Hard-Lock: tambahkan 1 survey_response terkait proyek -> DELETE harus 409 PROJECT_HAS_SURVEYS
      const surveyRow = await prisma.surveyResponse.create({
        data: {
          referenceNo: `SRV-M6-${runSuffix}`,
          source: "PUBLIC_GENERAL",
          category: "B",
          language: "id",
          projectId: createdProj.id,
          projectCodeSnapshot: createdProj.code,
          projectNameSnapshot: "Proyek Uji Persinyalan MOD-06",
          clientName: "Responden Uji",
          periodYear: 2026,
          periodMonth: 12,
        },
      });
      createdSurveyIds.push(surveyRow.id);

      const deleteBlockedRes = await fetch(`${baseUrl}/api/master-data/projects/${createdProj.id}`, {
        method: "DELETE",
        headers: { Cookie: adminCookie },
      });
      assert.equal(deleteBlockedRes.status, 409);
      const deleteBlockedBody = (await deleteBlockedRes.json()) as { error: string };
      assert.equal(deleteBlockedBody.error, "PROJECT_HAS_SURVEYS");

      // Pastikan proyek masih ada di DB
      const stillExists = await prisma.project.findUnique({ where: { id: createdProj.id } });
      assert.ok(stillExists);

      // 8. CRUD Personel + Cek Duplikat + Audit Trail
      const empCode = `TST-M6-EMP-${runSuffix}`;
      const empEmail = `pic.m6.${runSuffix.toLowerCase()}@lrs.co.id`;
      const createPersRes = await fetch(`${baseUrl}/api/master-data/personnel`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          employeeCode: empCode,
          name: "Ir. Personel Uji MOD-06",
          division: "Divisi Persinyalan",
          whatsapp: "081234500001",
          email: empEmail,
          isActive: true,
        }),
      });
      assert.equal(createPersRes.status, 201);
      const createdPers = (await createPersRes.json()) as { id: string; email: string };
      createdPersonnelIds.push(createdPers.id);

      // Duplikat email ditolak 409
      const dupPersRes = await fetch(`${baseUrl}/api/master-data/personnel`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          name: "Duplikat Email",
          division: "Divisi Uji",
          email: empEmail,
        }),
      });
      assert.equal(dupPersRes.status, 409);

      // Update & Delete Personel
      const updatePersRes = await fetch(`${baseUrl}/api/master-data/personnel/${createdPers.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ isActive: false }),
      });
      assert.equal(updatePersRes.status, 200);

      const deletePersRes = await fetch(`${baseUrl}/api/master-data/personnel/${createdPers.id}`, {
        method: "DELETE",
        headers: { Cookie: adminCookie },
      });
      assert.equal(deletePersRes.status, 200);

      // 9. Verifikasi Audit Trail tercatat untuk proyek & personel
      const auditCount = await prisma.auditLog.count({
        where: {
          module: "PROJECT_PERSONNEL",
          targetRef: { in: [projCode, empCode] },
        },
      });
      assert.ok(auditCount >= 5, `Expected >= 5 audit logs, got ${auditCount}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
