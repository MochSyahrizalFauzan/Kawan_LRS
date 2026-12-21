import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import { createApp } from "../../app.js";
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from "../../core/auth-security/index.js";
import { checkDatabaseConnection, disconnectPrisma, prisma } from "../../core/prisma.js";
import { disconnectRedis } from "../../core/redis.js";
import { RbacAuditService } from "./rbac-audit.service.js";

function extractCookieValue(setCookieHeaders: string[], name: string): string | null {
  for (const header of setCookieHeaders) {
    const prefix = `${name}=`;
    if (header.startsWith(prefix)) {
      const value = header.slice(prefix.length).split(";")[0];
      return value ?? null;
    }
  }
  return null;
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

describe("MOD-08 (rbac-audit) — Unit & Live MySQL Integration", () => {
  after(async () => {
    await disconnectRedis();
    await disconnectPrisma();
  });

  it("exposes CSR service metadata", () => {
    const service = new RbacAuditService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-08",
      status: "implemented",
    });
  });

  it("enforces full Auth lifecycle, RBAC 401/403, Hard-Lock survey.delete, Anti-Lockout, sanitized Audit Trail & CSV/XLSX export", async (t) => {
    try {
      await checkDatabaseConnection(prisma);
    } catch {
      t.skip("MySQL tidak aktif; melewati live integration test MOD-08.");
      return;
    }

    const app = createApp({
      authRouterOptions: {
        loginRateLimit: { maxRequests: 100, windowMs: 60_000, redisClient: null, keyPrefix: `test:auth:${randomUUID().slice(0, 6)}` },
      },
    });
    const server = app.listen(0);
    const address = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const runId = randomUUID().slice(0, 8);
    const testStart = new Date();
    const createdUserIds: string[] = [];
    const createdRoleIds: string[] = [];

    const seedEmail = (process.env.SEED_SUPER_ADMIN_EMAIL ?? "superadmin@lrs.co.id").trim();
    const seedPassword = process.env.SEED_SUPER_ADMIN_PASSWORD ?? "KawanLrs!2026";

    try {
      // 1. Unauthenticated /me & /rbac/users -> 401
      const unauthMe = await fetch(`${baseUrl}/api/auth/me`);
      assert.equal(unauthMe.status, 401);
      const unauthUsers = await fetch(`${baseUrl}/api/rbac/users`);
      assert.equal(unauthUsers.status, 401);

      // 2. Wrong credentials -> 401
      const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: seedEmail, password: "WrongPassword!999" }),
      });
      assert.equal(badLogin.status, 401);

      // 3. Valid Login (Super Admin) -> HttpOnly cookies + /me
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: seedEmail, password: seedPassword }),
      });
      assert.equal(loginRes.status, 200);
      const loginCookies = loginRes.headers.getSetCookie();
      let accessCookie = extractCookieValue(loginCookies, ACCESS_TOKEN_COOKIE);
      const refreshCookie1 = extractCookieValue(loginCookies, REFRESH_TOKEN_COOKIE);
      assert.ok(accessCookie && refreshCookie1, "Login harus menerbitkan HttpOnly access & refresh cookies");

      const loginBody = await readJson(loginRes);
      const superUser = loginBody.user as { id: string; role: { id: string; code: string } };
      assert.equal(superUser.role.code, "SUPER_ADMIN");

      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: `${ACCESS_TOKEN_COOKIE}=${accessCookie}` },
      });
      assert.equal(meRes.status, 200);

      // 4. Refresh Rotation + Token Reuse Attack Detection
      const refreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
        method: "POST",
        headers: { Cookie: `${REFRESH_TOKEN_COOKIE}=${refreshCookie1}` },
      });
      assert.equal(refreshRes.status, 200);
      const rotatedCookies = refreshRes.headers.getSetCookie();
      const refreshCookie2 = extractCookieValue(rotatedCookies, REFRESH_TOKEN_COOKIE);
      assert.ok(refreshCookie2 && refreshCookie2 !== refreshCookie1);

      // Replay refreshCookie1 -> 401 REFRESH_TOKEN_REUSE_DETECTED & revokes refreshCookie2!
      const reuseRes = await fetch(`${baseUrl}/api/auth/refresh`, {
        method: "POST",
        headers: { Cookie: `${REFRESH_TOKEN_COOKIE}=${refreshCookie1}` },
      });
      assert.equal(reuseRes.status, 401);
      assert.equal((await readJson(reuseRes)).error, "REFRESH_TOKEN_REUSE_DETECTED");

      const revokedFamilyCheck = await fetch(`${baseUrl}/api/auth/refresh`, {
        method: "POST",
        headers: { Cookie: `${REFRESH_TOKEN_COOKIE}=${refreshCookie2}` },
      });
      assert.equal(revokedFamilyCheck.status, 401);

      // Re-login cleanly for RBAC CRUD tests
      const login2 = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: seedEmail, password: seedPassword }),
      });
      assert.equal(login2.status, 200);
      const login2Cookies = login2.headers.getSetCookie();
      accessCookie = extractCookieValue(login2Cookies, ACCESS_TOKEN_COOKIE)!;
      const activeRefreshCookie = extractCookieValue(login2Cookies, REFRESH_TOKEN_COOKIE)!;
      const authHeader = { Cookie: `${ACCESS_TOKEN_COOKIE}=${accessCookie}` };

      // 5. Reject creating user with PUBLIC_CLIENT (non-internal role)
      const publicRole = await prisma.role.findUniqueOrThrow({ where: { code: "PUBLIC_CLIENT" } });
      const picRole = await prisma.role.findUniqueOrThrow({ where: { code: "PIC_PROYEK_AM" } });

      const nonInternalRes = await fetch(`${baseUrl}/api/rbac/users`, {
        method: "POST",
        headers: { ...authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: `pub_${runId}`,
          email: `pub_${runId}@lrs.co.id`,
          fullName: "Invalid Public User",
          password: "TestPassword!2026",
          roleId: publicRole.id,
        }),
      });
      assert.equal(nonInternalRes.status, 400);
      assert.equal((await readJson(nonInternalRes)).error, "INVALID_INTERNAL_ROLE");

      // 6. Create internal PIC user + verify 403 on /api/rbac/users & /api/audit-logs
      const createPicRes = await fetch(`${baseUrl}/api/rbac/users`, {
        method: "POST",
        headers: { ...authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: `pic_mod08_${runId}`,
          email: `pic_mod08_${runId}@lrs.co.id`,
          fullName: "PIC Uji MOD-08",
          password: "PicPassword!2026",
          roleId: picRole.id,
          unit: "Unit Proyek Uji",
        }),
      });
      assert.equal(createPicRes.status, 201);
      const createdPic = (await readJson(createPicRes)) as { id: string; username: string };
      createdUserIds.push(createdPic.id);

      const picLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: createdPic.username, password: "PicPassword!2026" }),
      });
      assert.equal(picLogin.status, 200);
      const picAccess = extractCookieValue(picLogin.headers.getSetCookie(), ACCESS_TOKEN_COOKIE)!;

      const picForbiddenRbac = await fetch(`${baseUrl}/api/rbac/users`, {
        headers: { Cookie: `${ACCESS_TOKEN_COOKIE}=${picAccess}` },
      });
      assert.equal(picForbiddenRbac.status, 403);

      const picForbiddenAudit = await fetch(`${baseUrl}/api/audit-logs`, {
        headers: { Cookie: `${ACCESS_TOKEN_COOKIE}=${picAccess}` },
      });
      assert.equal(picForbiddenAudit.status, 403);

      // 7. Reset Password -> verify audit_logs NEVER contains passwordHash
      const resetRes = await fetch(`${baseUrl}/api/rbac/users/${createdPic.id}/reset-password`, {
        method: "POST",
        headers: { ...authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: "NewPicPassword!2026" }),
      });
      assert.equal(resetRes.status, 200);

      // 8. Audit Hard-Lock (`survey.delete`) on Custom Role & User Override -> 403 AUDIT_HARD_LOCKED
      const hardLockRoleRes = await fetch(`${baseUrl}/api/rbac/roles`, {
        method: "POST",
        headers: { ...authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({
          code: `LOCKED_TEST_${runId.toUpperCase()}`,
          name: "Role Uji Hard-Lock",
          permissionKeys: ["dashboard.view", "survey.delete"],
        }),
      });
      assert.equal(hardLockRoleRes.status, 403);
      assert.equal((await readJson(hardLockRoleRes)).error, "AUDIT_HARD_LOCKED");

      const hardLockOverrideRes = await fetch(`${baseUrl}/api/rbac/users/${createdPic.id}/overrides`, {
        method: "PUT",
        headers: { ...authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({ permissionKey: "survey.delete", allowed: true }),
      });
      assert.equal(hardLockOverrideRes.status, 403);
      assert.equal((await readJson(hardLockOverrideRes)).error, "AUDIT_HARD_LOCKED");

      // 9. Create & update valid Custom Role + User Override (`allowed: true` -> delete override)
      const customRoleRes = await fetch(`${baseUrl}/api/rbac/roles`, {
        method: "POST",
        headers: { ...authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({
          code: `AUDITOR_${runId.toUpperCase()}`,
          name: "Auditor Custom Uji",
          permissionKeys: ["dashboard.view", "audit.view"],
        }),
      });
      assert.equal(customRoleRes.status, 201);
      const customRole = (await readJson(customRoleRes)) as { id: string };
      createdRoleIds.push(customRole.id);

      const grantOverrideRes = await fetch(`${baseUrl}/api/rbac/users/${createdPic.id}/overrides`, {
        method: "PUT",
        headers: { ...authHeader, "Content-Type": "application/json" },
        body: JSON.stringify({ permissionKey: "dashboard.view", allowed: true, reason: "Uji override allow" }),
      });
      assert.equal(grantOverrideRes.status, 200);
      const overrideBody = await readJson(grantOverrideRes);
      assert.ok((overrideBody.effectivePermissions as string[]).includes("dashboard.view"));

      const delOverrideRes = await fetch(`${baseUrl}/api/rbac/users/${createdPic.id}/overrides/dashboard.view`, {
        method: "DELETE",
        headers: authHeader,
      });
      assert.equal(delOverrideRes.status, 200);

      // 10. Anti-Lockout on sole active Super Admin
      const activeSuperCount = await prisma.user.count({
        where: { isActive: true, role: { isSuperAdmin: true } },
      });
      if (activeSuperCount === 1) {
        const deactivateSuper = await fetch(`${baseUrl}/api/rbac/users/${superUser.id}`, {
          method: "PATCH",
          headers: { ...authHeader, "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: false }),
        });
        assert.equal(deactivateSuper.status, 409);
        assert.equal((await readJson(deactivateSuper)).error, "ANTI_LOCKOUT_PROTECTED");

        const revokeSuperRole = await fetch(`${baseUrl}/api/rbac/roles/${superUser.role.id}/permissions`, {
          method: "PUT",
          headers: { ...authHeader, "Content-Type": "application/json" },
          body: JSON.stringify({ permissionKeys: ["dashboard.view"] }),
        });
        assert.equal(revokeSuperRole.status, 409);
        assert.equal((await readJson(revokeSuperRole)).error, "ANTI_LOCKOUT_PROTECTED");
      }

      // 11. Audit Trail Read-Only Filter + No passwordHash Leak + CSV/XLSX Export
      const auditListRes = await fetch(`${baseUrl}/api/audit-logs?module=RBAC&page=1&pageSize=20`, {
        headers: authHeader,
      });
      assert.equal(auditListRes.status, 200);
      const auditListBody = await readJson(auditListRes);
      const auditItems = auditListBody.items as Array<Record<string, unknown>>;
      assert.ok(auditItems.length >= 1);
      const serializedAudits = JSON.stringify(auditItems);
      assert.equal(serializedAudits.includes("passwordHash"), false, "passwordHash DILARANG bocor ke audit_logs!");
      assert.equal(serializedAudits.includes("scrypt$"), false, "Hash scrypt DILARANG bocor ke audit_logs!");

      const csvExportRes = await fetch(`${baseUrl}/api/audit-logs/export?format=csv&module=RBAC`, {
        headers: authHeader,
      });
      assert.equal(csvExportRes.status, 200);
      assert.ok((csvExportRes.headers.get("content-disposition") ?? "").includes(".csv"));
      const csvText = await csvExportRes.text();
      assert.ok(csvText.includes("CREATE_USER"));

      const xlsxExportRes = await fetch(`${baseUrl}/api/audit-logs/export?format=xlsx&module=RBAC`, {
        headers: authHeader,
      });
      assert.equal(xlsxExportRes.status, 200);
      assert.ok((xlsxExportRes.headers.get("content-disposition") ?? "").includes(".xlsx"));
      const xlsxBuf = Buffer.from(await xlsxExportRes.arrayBuffer());
      assert.ok(xlsxBuf.length > 500);

      // 12. Logout revokes refresh token & clears cookies
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: "POST",
        headers: { Cookie: `${ACCESS_TOKEN_COOKIE}=${accessCookie}; ${REFRESH_TOKEN_COOKIE}=${activeRefreshCookie}` },
      });
      assert.equal(logoutRes.status, 200);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });

      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      if (createdRoleIds.length > 0) {
        await prisma.role.deleteMany({ where: { id: { in: createdRoleIds } } });
      }
      await prisma.auditLog.deleteMany({
        where: {
          createdAt: { gte: testStart },
          OR: [
            { targetRef: { contains: runId } },
            { targetRef: { contains: runId.toUpperCase() } },
            { action: { in: ["USER_LOGIN", "USER_LOGOUT", "EXPORT_AUDIT_LOGS_CSV", "EXPORT_AUDIT_LOGS_XLSX"] } },
          ],
        },
      });
    }
  });
});
