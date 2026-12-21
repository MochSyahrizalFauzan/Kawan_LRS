import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import { createApp } from "../../app.js";
import { hashPassword } from "../../core/auth-security/index.js";
import { prisma } from "../../core/prisma.js";
import { escapeXml, wrapSvgTextLines } from "./qr-card-renderer.js";
import { encodeQrMatrix } from "./qr-encoder.js";
import { QrLinksService } from "./qr-links.service.js";

function extractCookieHeader(setCookieHeaders: string[]): string {
  return setCookieHeaders
    .map((item) => item.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

describe("MOD-05 (qr-links) — Unit & Live MySQL Integration", () => {
  const createdQrIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdShortCodes: string[] = [];

  after(async () => {
    try {
      if (createdQrIds.length > 0) {
        await prisma.qrLink.deleteMany({ where: { id: { in: createdQrIds } } });
      }
      if (createdProjectIds.length > 0) {
        await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
      }
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      if (createdShortCodes.length > 0) {
        await prisma.auditLog.deleteMany({
          where: {
            module: "QR_LINK",
            targetRef: { in: createdShortCodes },
          },
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("exposes CSR service metadata & safely escapes/wraps SVG text", () => {
    const service = new QrLinksService();
    const meta = service.getModuleMetadata();
    assert.equal(meta.moduleCode, "MOD-05");
    assert.equal(meta.status, "active");

    assert.equal(escapeXml(`PT <A & B> "C" 'D'`), "PT &lt;A &amp; B&gt; &quot;C&quot; &apos;D&apos;");
    const wrapped = wrapSvgTextLines(
      "Modernisasi Sistem Persinyalan Elektrik Lintas Manggarai Bekasi Cikarang Tahap Dua",
      32,
      2,
    );
    assert.equal(wrapped.length, 2);
    assert.ok(wrapped[1]!.endsWith("…"));

    // Verifikasi invariant ISO/IEC 18004 QR matrix (finder patterns, timing, dark module)
    const qr = encodeQrMatrix("http://localhost:3000/q/abc12345");
    assert.equal(qr.size, 17 + 4 * qr.version);
    assert.equal(qr.modules[0]![0], true);
    assert.equal(qr.modules[3]![3], true);
    assert.equal(qr.modules[0]![qr.size - 1], true);
    assert.equal(qr.modules[qr.size - 1]![0], true);
    assert.equal(qr.modules[qr.size - 8]![8], true); // Dark module (4*v+9, 8)
    assert.equal(qr.modules[6]![8], true); // Timing pattern even = dark
    assert.equal(qr.modules[6]![9], false); // Timing pattern odd = light
  });

  it("enforces QR creation, SVG/PNG card rendering, public resolve + visit tracking, markSubmitted, 410 states, RBAC & Audit Trail", async () => {
    const app = createApp({
      authRouterOptions: {
        loginRateLimit: { maxRequests: 100, windowMs: 60_000, redisClient: null },
      },
      qrLinksRouterOptions: {
        resolveRateLimit: { maxRequests: 100, windowMs: 60_000, redisClient: null },
      },
    });
    const server = app.listen(0);
    const service = new QrLinksService();

    const runSuffix = Date.now().toString(36).slice(-5).toUpperCase();
    const picEmail = `pic.m5.${runSuffix.toLowerCase()}@lrs.co.id`;
    const picPass = "PicM5!2026";
    const superAdminEmail = process.env.SEED_SUPER_ADMIN_EMAIL ?? "superadmin@lrs.co.id";
    const superAdminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD ?? "KawanLrs!2026";

    try {
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;

      // Siapkan user PIC_PROYEK_AM + 1 proyek ACTIVE + 1 proyek COMPLETED
      const picRole = await prisma.role.findUniqueOrThrow({ where: { code: "PIC_PROYEK_AM" } });
      const picUser = await prisma.user.create({
        data: {
          username: `pic_m5_${runSuffix.toLowerCase()}`,
          email: picEmail,
          fullName: "PIC Proyek Uji MOD-05",
          passwordHash: hashPassword(picPass),
          roleId: picRole.id,
          isActive: true,
        },
      });
      createdUserIds.push(picUser.id);

      const activeProj = await prisma.project.create({
        data: {
          code: `TST-M5-ACT-${runSuffix}`,
          name: `Proyek Aktif <Uji & QR> ${runSuffix}`,
          clientName: "PT KAI Commuter",
          status: "ACTIVE",
        },
      });
      createdProjectIds.push(activeProj.id);

      const completedProj = await prisma.project.create({
        data: {
          code: `TST-M5-CMP-${runSuffix}`,
          name: `Proyek Selesai ${runSuffix}`,
          clientName: "PT MRT Jakarta",
          status: "COMPLETED",
        },
      });
      createdProjectIds.push(completedProj.id);

      // Login PIC & Super Admin
      const picLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: picEmail, password: picPass }),
      });
      assert.equal(picLogin.status, 200);
      const picCookie = extractCookieHeader(picLogin.headers.getSetCookie());

      const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: superAdminEmail, password: superAdminPassword }),
      });
      assert.equal(adminLogin.status, 200);
      const adminCookie = extractCookieHeader(adminLogin.headers.getSetCookie());

      // 1. Tolak buat QR untuk proyek non-ACTIVE (409 PROJECT_NOT_ACTIVE)
      const inactiveProjQrRes = await fetch(`${baseUrl}/api/qr-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: picCookie },
        body: JSON.stringify({
          title: "QR Proyek Nonaktif",
          type: "PROJECT",
          projectId: completedProj.id,
          categoryMode: "OPEN",
          expiryPreset: "7d",
        }),
      });
      assert.equal(inactiveProjQrRes.status, 409);

      // 2. Tolak LOCKED tanpa lockedCategory (400)
      const invalidLockedRes = await fetch(`${baseUrl}/api/qr-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: picCookie },
        body: JSON.stringify({
          title: "QR Locked Invalid",
          type: "PROJECT",
          projectId: activeProj.id,
          categoryMode: "LOCKED",
          expiryPreset: "7d",
        }),
      });
      assert.equal(invalidLockedRes.status, 400);

      // 3. PIC Proyek / AM membuat QR PROJECT mode LOCKED (Kategori B)
      const createQrRes = await fetch(`${baseUrl}/api/qr-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: picCookie },
        body: JSON.stringify({
          title: "Survei Pelaksanaan Proyek Uji MOD-05",
          type: "PROJECT",
          projectId: activeProj.id,
          categoryMode: "LOCKED",
          lockedCategory: "B",
          prefillClientInstitution: "PT KAI Commuter",
          expiryPreset: "7d",
        }),
      });
      assert.equal(createQrRes.status, 201);
      const createdQr = (await createQrRes.json()) as {
        id: string;
        shortCode: string;
        shortUrl: string;
        status: string;
        categoryMode: string;
        lockedCategory: string;
      };
      createdQrIds.push(createdQr.id);
      createdShortCodes.push(createdQr.shortCode);
      assert.equal(createdQr.status, "ACTIVE");
      assert.equal(createdQr.categoryMode, "LOCKED");
      assert.equal(createdQr.lockedCategory, "B");
      assert.ok(createdQr.shortUrl.endsWith(`/q/${createdQr.shortCode}`));

      // 4. PIC dapat melihat SVG QR & mengunduh Kartu PNG 900x1260 (qr.view & qr.download)
      const svgRes = await fetch(`${baseUrl}/api/qr-links/${createdQr.id}/qr-svg`, {
        headers: { Cookie: picCookie },
      });
      assert.equal(svgRes.status, 200);
      const svgText = await svgRes.text();
      assert.ok(svgText.includes("<svg"));

      const pngRes = await fetch(`${baseUrl}/api/qr-links/${createdQr.id}/card-png`, {
        headers: { Cookie: picCookie },
      });
      assert.equal(pngRes.status, 200);
      assert.ok((pngRes.headers.get("content-disposition") ?? "").includes("attachment;"));
      const pngBuf = Buffer.from(await pngRes.arrayBuffer());
      // Verifikasi magic bytes PNG (89 50 4E 47)
      assert.equal(pngBuf[0], 0x89);
      assert.equal(pngBuf[1], 0x50);
      assert.equal(pngBuf[2], 0x4e);
      assert.equal(pngBuf[3], 0x47);
      assert.ok(pngBuf.length > 5000);

      // 5. Endpoint publik Zero-Login resolve mencatat openCount + qr_scan_logs + redirect Gateway `/?qr=...&visit=...&kategori=B`
      const resolveRes = await fetch(`${baseUrl}/api/qr-links/resolve/${createdQr.shortCode}`, {
        headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile" },
      });
      assert.equal(resolveRes.status, 200);
      const resolveBody = (await resolveRes.json()) as {
        valid: boolean;
        visitCode: string;
        redirectPath: string;
        lockedCategory: string;
      };
      assert.equal(resolveBody.valid, true);
      assert.ok(resolveBody.visitCode.startsWith("VIS-"));
      assert.ok(resolveBody.redirectPath.startsWith("/?"));
      assert.ok(resolveBody.redirectPath.includes(`qr=${createdQr.shortCode}`));
      assert.ok(resolveBody.redirectPath.includes(`visit=${resolveBody.visitCode}`));
      assert.ok(resolveBody.redirectPath.includes("kategori=B"));

      // Verifikasi openCount = 1 dan log tercatat
      const logsRes = await fetch(`${baseUrl}/api/qr-links/${createdQr.id}/logs`, {
        headers: { Cookie: picCookie },
      });
      assert.equal(logsRes.status, 200);
      const logsBody = (await logsRes.json()) as {
        qrLink: { openCount: number; submitCount: number; lastDevice: string };
        items: Array<{ visitCode: string; status: string; deviceType: string }>;
      };
      assert.equal(logsBody.qrLink.openCount, 1);
      assert.equal(logsBody.qrLink.lastDevice, "Smartphone");
      assert.equal(logsBody.items[0]?.visitCode, resolveBody.visitCode);
      assert.equal(logsBody.items[0]?.status, "OPENED");

      // 6. Hook konversi `markQrVisitSubmitted` memperbarui submitCount secara idempoten
      const firstSubmit = await service.markQrVisitSubmitted(resolveBody.visitCode, null);
      assert.equal(firstSubmit.updated, true);
      const duplicateSubmit = await service.markQrVisitSubmitted(resolveBody.visitCode, null);
      assert.equal(duplicateSubmit.updated, false);

      const qrAfterSubmit = await prisma.qrLink.findUniqueOrThrow({ where: { id: createdQr.id } });
      assert.equal(qrAfterSubmit.submitCount, 1);

      // 7. Uji 410 QR_EXPIRED
      const expiredQr = await prisma.qrLink.create({
        data: {
          qrCodeLabel: `QR-EXP-${runSuffix}`,
          shortCode: `exp${runSuffix.toLowerCase()}`,
          title: "QR Kedaluwarsa Uji",
          type: "GENERAL",
          categoryMode: "OPEN",
          expiresAt: new Date(Date.now() - 60_000),
        },
      });
      createdQrIds.push(expiredQr.id);

      const expiredRes = await fetch(`${baseUrl}/api/qr-links/resolve/${expiredQr.shortCode}`);
      assert.equal(expiredRes.status, 410);
      const expiredBody = (await expiredRes.json()) as { error: string };
      assert.equal(expiredBody.error, "QR_EXPIRED");

      // 8. Uji Revoke oleh PIC (diizinkan via qr.create) -> 410 QR_REVOKED pada resolve
      const revokeRes = await fetch(`${baseUrl}/api/qr-links/${createdQr.id}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: picCookie },
        body: JSON.stringify({ revokedReason: "Periode survei proyek ini sudah ditutup." }),
      });
      assert.equal(revokeRes.status, 200);

      const revokedResolveRes = await fetch(`${baseUrl}/api/qr-links/resolve/${createdQr.shortCode}`);
      assert.equal(revokedResolveRes.status, 410);
      const revokedBody = (await revokedResolveRes.json()) as { error: string };
      assert.equal(revokedBody.error, "QR_REVOKED");

      // 9. Uji 404 QR_NOT_FOUND
      const notFoundRes = await fetch(`${baseUrl}/api/qr-links/resolve/tidak-ada-xyz-999`);
      assert.equal(notFoundRes.status, 404);

      // 10. Uji Proteksi `qr-general` tidak bisa direvoke atau dihapus (409 QR_SYSTEM_PROTECTED)
      const generalQr = await prisma.qrLink.findUniqueOrThrow({ where: { shortCode: "qr-general" } });
      const revokeGeneralRes = await fetch(`${baseUrl}/api/qr-links/${generalQr.id}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({ revokedReason: "Coba cabut qr-general" }),
      });
      assert.equal(revokeGeneralRes.status, 409);

      const deleteGeneralRes = await fetch(`${baseUrl}/api/qr-links/${generalQr.id}`, {
        method: "DELETE",
        headers: { Cookie: adminCookie },
      });
      assert.equal(deleteGeneralRes.status, 409);

      // 11. RBAC Delete: PIC Proyek / AM ditolak 403, Super Admin diizinkan 200
      const picDeleteRes = await fetch(`${baseUrl}/api/qr-links/${createdQr.id}`, {
        method: "DELETE",
        headers: { Cookie: picCookie },
      });
      assert.equal(picDeleteRes.status, 403);

      const adminDeleteRes = await fetch(`${baseUrl}/api/qr-links/${createdQr.id}`, {
        method: "DELETE",
        headers: { Cookie: adminCookie },
      });
      assert.equal(adminDeleteRes.status, 200);

      // 12. Audit Trail tercatat untuk QR_CREATE, QR_REVOKE, QR_DELETE
      const qrAudits = await prisma.auditLog.findMany({
        where: { module: "QR_LINK", targetRef: createdQr.shortCode },
        select: { action: true },
      });
      const actions = new Set(qrAudits.map((a) => a.action));
      assert.ok(actions.has("QR_CREATE"));
      assert.ok(actions.has("QR_REVOKE"));
      assert.ok(actions.has("QR_DELETE"));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
