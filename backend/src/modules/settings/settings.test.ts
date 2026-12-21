import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { ComplaintSource, SurveySource } from "@prisma/client";
import { createApp } from "../../app.js";
import { hashPassword } from "../../core/auth-security/index.js";
import { prisma } from "../../core/prisma.js";
import { disconnectRedis } from "../../core/redis.js";
import { SettingsService } from "./settings.service.js";

async function startTestServer() {
  const app = createApp({
    authRouterOptions: {
      loginRateLimit: {
        maxRequests: 100,
        redisClient: null,
      },
    },
    settingsRouterOptions: {
      testEmailRateLimitMax: 50,
      useMemoryRateLimit: true,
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

describe("MOD-07 (settings) — Unit & Live MySQL + Redis Integration", () => {
  const createdUserIds: string[] = [];
  const createdRecipientIds: string[] = [];
  const createdEmailLogIds: string[] = [];
  const createdSurveyIds: string[] = [];
  const createdComplaintIds: string[] = [];
  let originalCsiTarget: string | null = null;

  after(async () => {
    if (originalCsiTarget !== null) {
      await prisma.systemSetting.updateMany({
        where: { key: "csi.target_pct" },
        data: { value: originalCsiTarget },
      });
    }
    if (createdEmailLogIds.length > 0) {
      await prisma.emailLog.deleteMany({ where: { id: { in: createdEmailLogIds } } });
    }
    if (createdRecipientIds.length > 0) {
      await prisma.notificationRecipient.deleteMany({ where: { id: { in: createdRecipientIds } } });
    }
    if (createdSurveyIds.length > 0) {
      await prisma.surveyResponse.deleteMany({ where: { id: { in: createdSurveyIds } } });
    }
    if (createdComplaintIds.length > 0) {
      await prisma.complaint.deleteMany({ where: { id: { in: createdComplaintIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await disconnectRedis();
  });

  it("exposes active CSR service metadata", () => {
    const service = new SettingsService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-07",
      status: "active",
    });
  });

  it("enforces secret-free settings, granular RBAC, recipient CRUD (409), TEST_EMAIL + log purge, and RBAC Bell Notifications", async () => {
    const { server, baseUrl } = await startTestServer();
    const tag = Date.now().toString(36);

    try {
      const currentSetting = await prisma.systemSetting.findUnique({
        where: { key: "csi.target_pct" },
      });
      originalCsiTarget = currentSetting?.value ?? "80.0";

      const sismanRole = await prisma.role.findUniqueOrThrow({ where: { code: "ADMIN_SISMAN" } });
      const viewerRole = await prisma.role.findUniqueOrThrow({ where: { code: "VIEWER_MANAJEMEN" } });
      const project = await prisma.project.findFirstOrThrow({
        where: { status: "ACTIVE" },
        orderBy: { code: "asc" },
      });

      const passwordHash = await hashPassword("Mod07Test!2026");
      const sismanUser = await prisma.user.create({
        data: {
          fullName: "Admin SisMan Test MOD07",
          username: `sisman_m07_${tag}`,
          email: `sisman_m07_${tag}@lrs.co.id`,
          passwordHash,
          roleId: sismanRole.id,
          isActive: true,
        },
      });
      createdUserIds.push(sismanUser.id);

      const viewerUser = await prisma.user.create({
        data: {
          fullName: "Viewer Test MOD07",
          username: `viewer_m07_${tag}`,
          email: `viewer_m07_${tag}@lrs.co.id`,
          passwordHash,
          roleId: viewerRole.id,
          isActive: true,
        },
      });
      createdUserIds.push(viewerUser.id);

      const sismanCookie = await loginAs(baseUrl, sismanUser.email, "Mod07Test!2026");
      const viewerCookie = await loginAs(baseUrl, viewerUser.email, "Mod07Test!2026");

      // 1. Viewer dilarang akses GET /api/settings -> 403
      const viewerSettingsRes = await fetch(`${baseUrl}/api/settings`, {
        headers: { Cookie: viewerCookie },
      });
      assert.equal(viewerSettingsRes.status, 403);

      // 2. GET /api/settings aman tanpa membocorkan secret env
      const getSettingsRes = await fetch(`${baseUrl}/api/settings`, {
        headers: { Cookie: sismanCookie },
      });
      assert.equal(getSettingsRes.status, 200);
      const settingsText = await getSettingsRes.text();
      assert.ok(!settingsText.includes("SMTP_PASS"));
      assert.ok(!settingsText.includes("RESEND_API_KEY"));
      const settingsJson = JSON.parse(settingsText) as {
        csiTargetPct: number;
        mailDriver: string;
        driverReadiness: { log: boolean };
      };
      assert.equal(settingsJson.driverReadiness.log, true);

      // 3. PATCH /api/settings ubah target CSI & pastikan audit tercatat
      const patchRes = await fetch(`${baseUrl}/api/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ csiTargetPct: 82.5 }),
      });
      assert.equal(patchRes.status, 200);
      const patched = (await patchRes.json()) as { csiTargetPct: number };
      assert.equal(patched.csiTargetPct, 82.5);

      // 4. CRUD Notification Recipient + tolak 409 duplikat
      const testEmail = `mutu.m07.${tag}@lrs.co.id`;
      const createRecRes = await fetch(`${baseUrl}/api/settings/recipients`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({
          name: "PIC Mutu Uji",
          email: testEmail,
          notifySurvey: true,
          notifyLowScore: true,
          notifyComplaint: true,
        }),
      });
      assert.equal(createRecRes.status, 201);
      const createdRec = (await createRecRes.json()) as { id: string; email: string };
      createdRecipientIds.push(createdRec.id);

      const dupRecRes = await fetch(`${baseUrl}/api/settings/recipients`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({
          name: "Duplikat",
          email: testEmail.toUpperCase(),
        }),
      });
      assert.equal(dupRecRes.status, 409);

      const patchRecRes = await fetch(`${baseUrl}/api/settings/recipients/${createdRec.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ notifySurvey: false, notes: "Khusus skor rendah & keluhan" }),
      });
      assert.equal(patchRecRes.status, 200);
      const patchedRec = (await patchRecRes.json()) as { notifySurvey: boolean };
      assert.equal(patchedRec.notifySurvey, false);

      // 5. Uji kirim TEST_EMAIL via driver log -> tercatat di email_logs
      const testMailRes = await fetch(`${baseUrl}/api/settings/email/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({
          recipientEmail: testEmail,
          note: `Uji otomatis MOD-07 ${tag}`,
        }),
      });
      assert.equal(testMailRes.status, 200, await testMailRes.clone().text());
      const testMailJson = (await testMailRes.json()) as {
        emailLogId: string;
        status: string;
        driver: string;
      };
      createdEmailLogIds.push(testMailJson.emailLogId);
      assert.equal(testMailJson.driver, "log");
      assert.equal(testMailJson.status, "LOGGED");

      // 6. List email logs menemukan TEST_EMAIL yang baru dibuat
      const logsRes = await fetch(
        `${baseUrl}/api/settings/email-logs?eventType=TEST_EMAIL&search=${encodeURIComponent(testEmail)}`,
        { headers: { Cookie: sismanCookie } },
      );
      assert.equal(logsRes.status, 200);
      const logsJson = (await logsRes.json()) as { items: { id: string }[] };
      assert.ok(logsJson.items.some((item) => item.id === testMailJson.emailLogId));

      // 7. Purge email logs lama (OLDER_THAN_30D tidak menghapus log baru, lalu uji hapus recipient)
      const purgeOldRes = await fetch(`${baseUrl}/api/settings/email-logs`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ mode: "OLDER_THAN_30D" }),
      });
      assert.equal(purgeOldRes.status, 200);
      const stillThere = await prisma.emailLog.findUnique({ where: { id: testMailJson.emailLogId } });
      assert.ok(stillThere, "Log email baru tidak boleh ikut terhapus oleh OLDER_THAN_30D");

      const delRecRes = await fetch(`${baseUrl}/api/settings/recipients/${createdRec.id}`, {
        method: "DELETE",
        headers: { Cookie: sismanCookie },
      });
      assert.equal(delRecRes.status, 200);

      // 8. Lonceng Notifikasi Dashboard (survei skor < 4 + keluhan baru -> mark read)
      const unreadSurvey = await prisma.surveyResponse.create({
        data: {
          referenceNo: `SRV-BELL-${tag}`,
          source: SurveySource.PUBLIC_GENERAL,
          category: "A",
          language: "id",
          projectId: project.id,
          projectCodeSnapshot: project.code,
          projectNameSnapshot: project.name,
          clientName: "Responden Lonceng Uji",
          submittedAt: new Date(),
          periodYear: 2026,
          periodMonth: 12,
          hasLowScore: true,
          isRead: false,
        },
      });
      createdSurveyIds.push(unreadSurvey.id);

      const unreadComplaint = await prisma.complaint.create({
        data: {
          ticketNo: `TKT-BELL-${tag}`,
          source: ComplaintSource.PUBLIC_FORM,
          language: "id",
          projectId: project.id,
          projectCodeSnapshot: project.code,
          projectNameSnapshot: project.name,
          reporterName: "Pelapor Lonceng Uji",
          complaintType: "TEKNIS",
          urgency: "TINGGI",
          title: `Kendala Lonceng ${tag}`,
          description: "Uraian kendala untuk uji lonceng notifikasi dashboard.",
          status: "OPEN",
          slaHours: 48,
          slaDueAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
          isRead: false,
          submittedAt: new Date(),
          periodYear: 2026,
          periodMonth: 12,
        },
      });
      createdComplaintIds.push(unreadComplaint.id);

      const bellRes = await fetch(`${baseUrl}/api/settings/notifications/bell`, {
        headers: { Cookie: sismanCookie },
      });
      assert.equal(bellRes.status, 200);
      const bellJson = (await bellRes.json()) as {
        unreadCount: number;
        items: { id: string; type: string; severity: string }[];
      };
      assert.ok(bellJson.unreadCount >= 2);
      assert.ok(bellJson.items.some((i) => i.id === unreadSurvey.id && i.severity === "WARNING"));
      assert.ok(bellJson.items.some((i) => i.id === unreadComplaint.id && i.type === "COMPLAINT"));

      // Tandai item survei sebagai dibaca
      const markItemRes = await fetch(`${baseUrl}/api/settings/notifications/bell/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ scope: "ITEM", itemType: "SURVEY", itemId: unreadSurvey.id }),
      });
      assert.equal(markItemRes.status, 200);
      const markAllRes = await fetch(`${baseUrl}/api/settings/notifications/bell/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sismanCookie },
        body: JSON.stringify({ scope: "COMPLAINT" }),
      });
      assert.equal(markAllRes.status, 200);

      const bellAfter = (await (
        await fetch(`${baseUrl}/api/settings/notifications/bell`, {
          headers: { Cookie: sismanCookie },
        })
      ).json()) as { items: { id: string }[] };
      assert.ok(!bellAfter.items.some((i) => i.id === unreadSurvey.id || i.id === unreadComplaint.id));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
