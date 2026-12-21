import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import cookieParser from "cookie-parser";
import express from "express";
import { hashSeedPassword } from "../../../prisma/seed.js";
import { checkDatabaseConnection, disconnectPrisma, prisma } from "../prisma.js";
import {
  ACCESS_TOKEN_COOKIE,
  AuthSecurityError,
  REFRESH_TOKEN_COOKIE,
  assertNotLastSuperAdmin,
  clearAuthCookies,
  createHoneypotMiddleware,
  createIdempotencyKeyMiddleware,
  createIpRateLimiter,
  createMinFillTimeMiddleware,
  createTurnstileMiddleware,
  getTokenConfig,
  hashPassword,
  issueSessionTokens,
  requireAuth,
  requirePermission,
  resolveUserPermissions,
  rotateRefreshToken,
  setAuthCookies,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
  verifyTurnstileToken,
  writeAuditLog,
  type AuthenticatedRequest,
} from "./index.js";

async function readJson(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

async function withExpressServer<T>(
  configure: (app: express.Express) => void,
  fn: (baseUrl: string) => Promise<T>,
): Promise<T> {
  const app = express();
  app.use(cookieParser());
  app.use(express.json());
  configure(app);

  const server = app.listen(0);
  try {
    const address = server.address() as AddressInfo;
    return await fn(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

describe("CORE-01 — Password, JWT & Cookie Helpers", () => {
  it("hashes and verifies passwords consistently with prisma/seed.ts scrypt format", () => {
    const coreHash = hashPassword("SecretLrs!2026");
    const seedHash = hashSeedPassword("SecretLrs!2026");

    assert.ok(coreHash.startsWith("scrypt$"));
    assert.equal(verifyPassword("SecretLrs!2026", coreHash), true);
    assert.equal(verifyPassword("SecretLrs!2026", seedHash), true);
    assert.equal(verifyPassword("WrongPassword", coreHash), false);
    assert.equal(verifyPassword("SecretLrs!2026", "not-a-valid-hash"), false);
  });

  it("signs and verifies JWT access tokens and sets HttpOnly SameSite=Lax cookies", async () => {
    const config = getTokenConfig({
      NODE_ENV: "production",
      JWT_ACCESS_SECRET: "test-super-secret-key-for-kawan-lrs",
      JWT_ACCESS_EXPIRES_IN: "10m",
      JWT_REFRESH_EXPIRES_IN: "7d",
      COOKIE_SECURE: "true",
    });

    const token = signAccessToken(
      {
        sub: "user-123",
        username: "sisman",
        email: "sisman@lrs.co.id",
        roleCode: "ADMIN_SISMAN",
        isSuperAdmin: false,
      },
      config,
    );

    const claims = verifyAccessToken(token, config);
    assert.equal(claims.sub, "user-123");
    assert.equal(claims.roleCode, "ADMIN_SISMAN");
    assert.equal(claims.type, "access");

    assert.throws(
      () => verifyAccessToken(token, { ...config, accessSecret: "wrong-secret" }),
      (err: unknown) => err instanceof AuthSecurityError && err.statusCode === 401,
    );

    await withExpressServer(
      (app) => {
        app.post("/set", (_req, res) => {
          setAuthCookies(res, { accessToken: token, refreshToken: "opaque-refresh" }, config);
          res.status(200).json({ ok: true });
        });
        app.post("/clear", (_req, res) => {
          clearAuthCookies(res, config);
          res.status(200).json({ ok: true });
        });
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/set`, { method: "POST" });
        const setCookieHeaders = res.headers.getSetCookie();
        assert.equal(setCookieHeaders.length, 2);
        const accessCookie = setCookieHeaders.find((c) => c.startsWith(`${ACCESS_TOKEN_COOKIE}=`));
        const refreshCookie = setCookieHeaders.find((c) => c.startsWith(`${REFRESH_TOKEN_COOKIE}=`));

        assert.ok(accessCookie?.includes("HttpOnly"));
        assert.ok(accessCookie?.includes("Secure"));
        assert.ok(accessCookie?.includes("SameSite=Lax"));
        assert.ok(refreshCookie?.includes("HttpOnly"));
        assert.ok(refreshCookie?.includes("Secure"));

        const clearRes = await fetch(`${baseUrl}/clear`, { method: "POST" });
        assert.equal(clearRes.status, 200);
      },
    );
  });
});

describe("CORE-01 — Public Endpoint Security Middlewares", () => {
  it("enforces IP rate limit (memory fallback), honeypot, min-fill-time, Turnstile, and Idempotency-Key", async () => {
    await withExpressServer(
      (app) => {
        app.post(
          "/public/submit",
          createIpRateLimiter({ windowMs: 60_000, maxRequests: 2, redisClient: null, keyPrefix: "test:rl" }),
          createIdempotencyKeyMiddleware(),
          createHoneypotMiddleware("website"),
          createMinFillTimeMiddleware({ minSeconds: 3, fieldName: "formStartedAt" }),
          createTurnstileMiddleware({
            secretKey: "test-secret",
            nodeEnv: "production",
            allowDevBypass: false,
            fetchImpl: async (_url, init) => {
              const body = String(init?.body ?? "");
              const ok = body.includes("response=valid-turnstile-token");
              return new Response(
                JSON.stringify({ success: ok, "error-codes": ok ? [] : ["invalid-input-response"] }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              );
            },
          }),
          (req, res) => {
            res.status(200).json({
              ok: true,
              idempotencyKey: (req as AuthenticatedRequest).idempotencyKey,
            });
          },
        );
      },
      async (baseUrl) => {
        const validStartedAt = Date.now() - 5000;

        // 1. Missing Idempotency-Key -> 400 (consumes 1st rate-limit slot)
        const r1 = await fetch(`${baseUrl}/public/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
          body: JSON.stringify({ formStartedAt: validStartedAt, turnstileToken: "valid-turnstile-token" }),
        });
        assert.equal(r1.status, 400);
        assert.equal((await readJson(r1)).error, "MISSING_IDEMPOTENCY_KEY");

        // 2. Honeypot triggered -> 400 (IP berbeda agar rate limit bersih)
        const rHoneypot = await fetch(`${baseUrl}/public/submit`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.0.0.2",
            "Idempotency-Key": "idem-honeypot-001",
          },
          body: JSON.stringify({
            website: "https://spam-bot.example",
            formStartedAt: validStartedAt,
            turnstileToken: "valid-turnstile-token",
          }),
        });
        assert.equal(rHoneypot.status, 400);
        assert.equal((await readJson(rHoneypot)).error, "BOT_DETECTED");

        // 3. Min fill time too fast -> 400
        const rFast = await fetch(`${baseUrl}/public/submit`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.0.0.3",
            "Idempotency-Key": "idem-fast-001",
          },
          body: JSON.stringify({
            formStartedAt: Date.now() - 500,
            turnstileToken: "valid-turnstile-token",
          }),
        });
        assert.equal(rFast.status, 400);
        assert.equal((await readJson(rFast)).error, "FORM_SUBMITTED_TOO_FAST");

        // 4. Turnstile gagal -> 403
        const rBadTurnstile = await fetch(`${baseUrl}/public/submit`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.0.0.4",
            "Idempotency-Key": "idem-turnstile-001",
          },
          body: JSON.stringify({
            formStartedAt: validStartedAt,
            turnstileToken: "bad-token",
          }),
        });
        assert.equal(rBadTurnstile.status, 403);
        assert.equal((await readJson(rBadTurnstile)).error, "TURNSTILE_VERIFICATION_FAILED");

        // 5. Request valid (1 & 2 sukses, ke-3 terkena 429 rate limit)
        for (let attempt = 1; attempt <= 2; attempt++) {
          const rOk = await fetch(`${baseUrl}/public/submit`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-forwarded-for": "10.0.0.5",
              "Idempotency-Key": `idem-valid-00${attempt}`,
            },
            body: JSON.stringify({
              formStartedAt: validStartedAt,
              turnstileToken: "valid-turnstile-token",
            }),
          });
          assert.equal(rOk.status, 200);
          assert.equal((await readJson(rOk)).idempotencyKey, `idem-valid-00${attempt}`);
        }

        const rLimited = await fetch(`${baseUrl}/public/submit`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "10.0.0.5",
            "Idempotency-Key": "idem-valid-003",
          },
          body: JSON.stringify({
            formStartedAt: validStartedAt,
            turnstileToken: "valid-turnstile-token",
          }),
        });
        assert.equal(rLimited.status, 429);
        assert.equal((await readJson(rLimited)).error, "TOO_MANY_REQUESTS");
        assert.ok(Number(rLimited.headers.get("Retry-After")) >= 1);
      },
    );
  });

  it("bypasses Turnstile cleanly in test/dev when secret key is empty, but rejects in production", async () => {
    const devResult = await verifyTurnstileToken(undefined, "127.0.0.1", {
      secretKey: "",
      nodeEnv: "development",
    });
    assert.equal(devResult.success, true);
    assert.equal(devResult.bypassed, true);

    const prodResult = await verifyTurnstileToken(undefined, "127.0.0.1", {
      secretKey: "",
      nodeEnv: "production",
    });
    assert.equal(prodResult.success, false);
    assert.equal(prodResult.bypassed, false);
  });
});

describe("CORE-01 — MySQL Integration (Token Rotation/Reuse, RBAC + Override + Hard-Lock, Anti-Lockout, AuditLog)", () => {
  after(async () => {
    await disconnectPrisma();
  });

  it("rotates refresh tokens, revokes whole family on token reuse, evaluates RBAC + hard-lock, enforces Anti-Lockout, and writes WIB audit logs", async (t) => {
    try {
      await checkDatabaseConnection(prisma);
    } catch {
      t.skip("MySQL tidak aktif; melewati integration test database CORE-01.");
      return;
    }

    const runId = randomUUID().slice(0, 8);
    const createdUserIds: string[] = [];
    const createdAuditIds: string[] = [];

    try {
      const picRole = await prisma.role.findUniqueOrThrow({ where: { code: "PIC_PROYEK_AM" } });
      const superRole = await prisma.role.findUniqueOrThrow({ where: { code: "SUPER_ADMIN" } });
      const permSurveyDelete = await prisma.permission.findUniqueOrThrow({ where: { key: "survey.delete" } });
      const permDashboardView = await prisma.permission.findUniqueOrThrow({ where: { key: "dashboard.view" } });
      const permQrCreate = await prisma.permission.findUniqueOrThrow({ where: { key: "qr.create" } });

      // Buat user PIC sementara
      const tempPic = await prisma.user.create({
        data: {
          username: `pic_test_${runId}`,
          email: `pic_test_${runId}@lrs.co.id`,
          fullName: "PIC Pengujian CORE-01",
          passwordHash: hashPassword("PicTest!2026"),
          roleId: picRole.id,
          isActive: true,
        },
      });
      createdUserIds.push(tempPic.id);

      // 1. Uji Refresh Token Rotation & Reuse Detection
      const session1 = await issueSessionTokens(
        {
          user: {
            id: tempPic.id,
            username: tempPic.username,
            email: tempPic.email,
            roleCode: picRole.code,
            isSuperAdmin: false,
          },
          ipAddress: "127.0.0.1",
          userAgent: "core01-test-agent",
        },
        prisma,
      );

      const session2 = await rotateRefreshToken(
        {
          rawRefreshToken: session1.refreshToken,
          ipAddress: "127.0.0.1",
          userAgent: "core01-test-agent",
        },
        prisma,
      );
      assert.equal(session2.familyId, session1.familyId);
      assert.notEqual(session2.refreshToken, session1.refreshToken);

      // Serangan Token Reuse: pakai ulang session1.refreshToken yang sudah dirotasi!
      await assert.rejects(
        () =>
          rotateRefreshToken(
            {
              rawRefreshToken: session1.refreshToken,
              ipAddress: "127.0.0.1",
            },
            prisma,
          ),
        (err: unknown) =>
          err instanceof AuthSecurityError &&
          err.statusCode === 401 &&
          err.code === "REFRESH_TOKEN_REUSE_DETECTED",
      );

      // Pastikan seluruh keluarga token (termasuk session2 yang tadinya aktif) kini sudah tercabut!
      const activeInFamily = await prisma.refreshToken.count({
        where: { familyId: session1.familyId, revokedAt: null },
      });
      assert.equal(activeInFamily, 0);

      // 2. Uji RBAC Evaluator + Override (`allowed: true` / `false`) + Audit Hard-Lock (`survey.delete`)
      await prisma.userPermissionOverride.createMany({
        data: [
          { userId: tempPic.id, permissionId: permDashboardView.id, allowed: true, reason: "Grant sementara" },
          { userId: tempPic.id, permissionId: permQrCreate.id, allowed: false, reason: "Revoke sementara" },
          { userId: tempPic.id, permissionId: permSurveyDelete.id, allowed: true, reason: "Uji hard-lock" },
        ],
      });

      const resolved = await resolveUserPermissions(tempPic.id, prisma);
      assert.ok(resolved);
      assert.equal(resolved.permissions.has("dashboard.view"), true, "Override allow harus menambah izin");
      assert.equal(resolved.permissions.has("qr.create"), false, "Override deny harus mencabut izin");
      assert.equal(resolved.permissions.has("qr.view"), true, "Izin bawaan role tetap aktif");
      assert.equal(
        resolved.permissions.has("survey.delete"),
        false,
        "Audit Hard-Lock: survey.delete HARUS tetap false walau ada override allowed=true",
      );

      // 3. Uji Express Middleware requireAuth + requirePermission
      const tokenConfig = getTokenConfig();
      const accessJwt = signAccessToken(
        {
          sub: tempPic.id,
          username: tempPic.username,
          email: tempPic.email,
          roleCode: picRole.code,
          isSuperAdmin: false,
        },
        tokenConfig,
      );

      await withExpressServer(
        (app) => {
          app.get("/protected/dashboard", requireAuth({ prismaClient: prisma }), requirePermission("dashboard.view"), (req, res) => {
            res.status(200).json({ userId: (req as AuthenticatedRequest).auth?.userId });
          });
          app.get("/protected/qr-create", requireAuth({ prismaClient: prisma }), requirePermission("qr.create"), (_req, res) => {
            res.status(200).json({ ok: true });
          });
          app.delete("/protected/survey", requireAuth({ prismaClient: prisma }), requirePermission("survey.delete"), (_req, res) => {
            res.status(200).json({ ok: true });
          });
        },
        async (baseUrl) => {
          const noAuth = await fetch(`${baseUrl}/protected/dashboard`);
          assert.equal(noAuth.status, 401);

          const okRes = await fetch(`${baseUrl}/protected/dashboard`, {
            headers: { Cookie: `${ACCESS_TOKEN_COOKIE}=${accessJwt}` },
          });
          assert.equal(okRes.status, 200);
          assert.equal((await readJson(okRes)).userId, tempPic.id);

          const forbiddenRes = await fetch(`${baseUrl}/protected/qr-create`, {
            headers: { Cookie: `${ACCESS_TOKEN_COOKIE}=${accessJwt}` },
          });
          assert.equal(forbiddenRes.status, 403);
          assert.equal((await readJson(forbiddenRes)).error, "FORBIDDEN");

          const hardLockRes = await fetch(`${baseUrl}/protected/survey`, {
            method: "DELETE",
            headers: { Cookie: `${ACCESS_TOKEN_COOKIE}=${accessJwt}` },
          });
          assert.equal(hardLockRes.status, 403);
          assert.equal((await readJson(hardLockRes)).error, "AUDIT_HARD_LOCKED");
        },
      );

      // 4. Uji Proteksi Anti-Lockout pada Super Admin aktif terakhir
      const activeSuperAdmins = await prisma.user.findMany({
        where: { isActive: true, role: { isSuperAdmin: true } },
      });
      assert.ok(activeSuperAdmins.length >= 1, "Minimal 1 Super Admin aktif hasil seed harus ada");

      if (activeSuperAdmins.length === 1) {
        const soleSuperAdmin = activeSuperAdmins[0];
        await assert.rejects(
          () => assertNotLastSuperAdmin({ action: "DEACTIVATE_USER", targetUserId: soleSuperAdmin.id }, prisma),
          (err: unknown) => err instanceof AuthSecurityError && err.code === "ANTI_LOCKOUT_PROTECTED",
        );
        await assert.rejects(
          () =>
            assertNotLastSuperAdmin(
              {
                action: "REVOKE_RBAC_PERMISSION",
                targetUserId: soleSuperAdmin.id,
                revokedPermissionKey: "rbac.roles.manage",
              },
              prisma,
            ),
          (err: unknown) => err instanceof AuthSecurityError && err.code === "ANTI_LOCKOUT_PROTECTED",
        );

        // Tambahkan Super Admin kedua sementara -> mutasi pada Super Admin pertama kini diperbolehkan
        const secondSuper = await prisma.user.create({
          data: {
            username: `sa_test_${runId}`,
            email: `sa_test_${runId}@lrs.co.id`,
            fullName: "Super Admin Pengujian",
            passwordHash: hashPassword("SaTest!2026"),
            roleId: superRole.id,
            isActive: true,
          },
        });
        createdUserIds.push(secondSuper.id);

        await assert.doesNotReject(() =>
          assertNotLastSuperAdmin({ action: "DEACTIVATE_USER", targetUserId: soleSuperAdmin.id }, prisma),
        );
      }

      // 5. Uji Audit Trail Writer (`writeAuditLog`) berstempel WIB
      const auditResult = await writeAuditLog(
        {
          actorUserId: tempPic.id,
          actorName: tempPic.fullName,
          actorEmail: tempPic.email,
          module: "SECURITY",
          action: "CORE01_TEST_EVENT",
          targetType: "User",
          targetId: tempPic.id,
          targetRef: tempPic.username,
          reason: "Pengujian append-only audit trail WIB",
          beforePayload: { isActive: true },
          afterPayload: { isActive: true, tested: true },
          ipAddress: "127.0.0.1",
          userAgent: "core01-test-agent",
        },
        prisma,
      );
      createdAuditIds.push(auditResult.id);
      assert.ok(auditResult.timestampWib.endsWith("+07:00"));

      const storedAudit = await prisma.auditLog.findUnique({ where: { id: auditResult.id } });
      assert.ok(storedAudit);
      assert.equal(storedAudit.module, "SECURITY");
      assert.equal(storedAudit.action, "CORE01_TEST_EVENT");
    } finally {
      if (createdAuditIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { id: { in: createdAuditIds } } });
      }
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    }
  });
});
