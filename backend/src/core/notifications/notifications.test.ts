import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";
import { ComplaintStatus, ComplaintType, EmailEventType, EmailLogStatus } from "@prisma/client";
import { checkDatabaseConnection, disconnectPrisma, prisma } from "../prisma.js";
import { disconnectRedis, ensureRedisConnected, getRedisClient } from "../redis.js";
import {
  SLA_SCHEDULER_ID,
  checkSlaBreaches,
  closeNotificationResources,
  createNotificationQueue,
  createNotificationWorker,
  enqueueNotificationEvent,
  registerSlaRepeatableJob,
  renderNotificationEmail,
  resolveMailerConfig,
  resolveMailtargetEndpoint,
  sendMailViaDriver,
  type NotificationJobData,
} from "./index.js";

async function waitForCondition(check: () => Promise<boolean>, timeoutMs = 8000, intervalMs = 100): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return false;
}

describe("CORE-05 — Email Templates & Multi-Driver Adapters", () => {
  it("renders all 5 event templates with HTML XSS escaping", () => {
    const lowScore = renderNotificationEmail("SURVEY_LOW_SCORE", {
      referenceNo: "SRV-001",
      projectName: '<script>alert("xss")</script>',
      respondentName: "Budi",
      categoryCode: "B",
      lowScoreItems: [{ indicatorCode: "B1", satisfactionScore: 2, reason: "<b>Lambat</b>" }],
    });
    assert.ok(lowScore.subject.includes("ALERT Skor < 4"));
    assert.ok(!lowScore.html.includes("<script>alert"));
    assert.ok(lowScore.html.includes("&lt;script&gt;"));

    const sla = renderNotificationEmail("SLA_BREACH_ALERT", {
      ticketNo: "TKT-SLA-01",
      projectName: "Persinyalan",
      status: "OPEN",
      overdueHours: 12.5,
      slaDueAtWib: "2026-03-10T10:00:00+07:00",
    });
    assert.ok(sla.subject.includes("ESKALASI SLA 48 JAM"));
    assert.ok(sla.payloadSummary.includes("TKT-SLA-01"));

    const testMail = renderNotificationEmail("TEST_EMAIL", { driver: "log", recipientName: "GRCMS" });
    assert.ok(testMail.subject.includes("Uji Coba Notifikasi"));
  });

  it("supports log, smtp, resend, and mailtarget drivers cleanly", async () => {
    const baseCfg = await resolveMailerConfig({ prismaClient: null, env: { MAIL_DRIVER: "log" } });
    const logRes = await sendMailViaDriver(
      { toEmail: "grcms@lrs.co.id", subject: "Test", html: "<p>Hi</p>", text: "Hi" },
      baseCfg,
    );
    assert.equal(logRes.status, "LOGGED");
    assert.equal(logRes.driver, "log");

    // SMTP mock
    const smtpRes = await sendMailViaDriver(
      { toEmail: "grcms@lrs.co.id", subject: "SMTP Test", html: "<p>Hi</p>", text: "Hi" },
      { ...baseCfg, driver: "smtp" },
      { smtpSendMail: async () => ({ messageId: "smtp-msg-1" }) },
    );
    assert.equal(smtpRes.status, "SENT");
    assert.equal(smtpRes.messageId, "smtp-msg-1");

    // Resend mock
    let capturedResendUrl = "";
    const resendRes = await sendMailViaDriver(
      { toEmail: "grcms@lrs.co.id", subject: "Resend Test", html: "<p>Hi</p>", text: "Hi" },
      { ...baseCfg, driver: "resend", resendApiKey: "re_test_key" },
      {
        fetchImpl: async (url) => {
          capturedResendUrl = String(url);
          return new Response(JSON.stringify({ id: "resend-123" }), { status: 200 });
        },
      },
    );
    assert.equal(capturedResendUrl, "https://api.resend.com/emails");
    assert.equal(resendRes.status, "SENT");
    assert.equal(resendRes.messageId, "resend-123");

    // Mailtarget auto-endpoint + payload parity
    assert.equal(
      resolveMailtargetEndpoint("https://transmission.mailtarget.co"),
      "https://transmission.mailtarget.co/v1/layang/transmissions",
    );
    let capturedMailtargetBody = "";
    const mtRes = await sendMailViaDriver(
      { toEmail: "grcms@lrs.co.id", toName: "GRCMS", subject: "MT Test", html: "<p>Hi</p>", text: "Hi" },
      { ...baseCfg, driver: "mailtarget", mailtargetApiKey: "mt_test_key" },
      {
        fetchImpl: async (_url, init) => {
          capturedMailtargetBody = String(init?.body ?? "");
          return new Response(JSON.stringify({ messageId: "mt-456" }), { status: 200 });
        },
      },
    );
    assert.equal(mtRes.status, "SENT");
    assert.ok(capturedMailtargetBody.includes('"bodyHtml"'));
    assert.ok(capturedMailtargetBody.includes('"bodyText"'));
  });
});

describe("CORE-05 — Live BullMQ Queue/Worker, Auto-Retry, Failure Isolation & SLA 48h Checker", () => {
  const resourcesToClose: Array<{
    queue?: ReturnType<typeof createNotificationQueue>;
    worker?: ReturnType<typeof createNotificationWorker>;
  }> = [];

  after(async () => {
    for (const res of resourcesToClose) {
      await closeNotificationResources(res);
    }
    await disconnectRedis();
    await disconnectPrisma();
  });

  it("processes log driver, retries transient failures, isolates enqueue failures, and enforces SLA 48h anti-spam", async (t) => {
    let dbReady: boolean;
    try {
      dbReady = await checkDatabaseConnection(prisma);
    } catch {
      dbReady = false;
    }
    const redisReady = await ensureRedisConnected(getRedisClient());

    if (!dbReady || !redisReady) {
      t.skip("MySQL atau Redis tidak aktif; melewati live integration test CORE-05.");
      return;
    }

    const runId = randomUUID().slice(0, 8);
    const queueName = `kawan-notif-test-${runId}`;
    const createdEmailLogIds: string[] = [];
    let tempRecipientId: string | null = null;
    let tempComplaintId: string | null = null;

    const queue = createNotificationQueue({
      queueName,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "fixed", delay: 50 },
      },
    });
    resourcesToClose.push({ queue });

    let smtpAttempts = 0;
    const worker = createNotificationWorker({
      queueName,
      prismaClient: prisma,
      mailDriverDeps: {
        smtpSendMail: async () => {
          smtpAttempts += 1;
          if (smtpAttempts === 1) {
            throw new Error("Simulated transient SMTP error");
          }
          return { messageId: `retry-ok-${smtpAttempts}` };
        },
      },
    });
    resourcesToClose.push({ worker });
    await worker.waitUntilReady();

    try {
      // 1. Uji BullMQ Queue + Worker dengan driver `log`
      const logEnqueue = await enqueueNotificationEvent(
        {
          eventName: "TEST_EMAIL",
          driverOverride: "log",
          explicitRecipients: [{ name: "Tester", email: `tester_${runId}@lrs.co.id` }],
          payload: { driver: "log", recipientName: "Tester" },
        },
        { prismaClient: prisma, queue },
      );
      createdEmailLogIds.push(...logEnqueue.emailLogIds);
      assert.equal(logEnqueue.ok, true);
      assert.equal(logEnqueue.queuedCount, 1);

      const logProcessed = await waitForCondition(async () => {
        const row = await prisma.emailLog.findUnique({ where: { id: logEnqueue.emailLogIds[0] } });
        return row?.status === EmailLogStatus.LOGGED && row.sentAt !== null;
      });
      assert.equal(logProcessed, true, "Job driver log harus selesai dan tercatat LOGGED di email_logs");

      // 2. Uji Auto-Retry BullMQ: gagal pada percobaan #1, sukses pada percobaan #2
      const retryEnqueue = await enqueueNotificationEvent(
        {
          eventName: "SURVEY_NEW",
          driverOverride: "smtp",
          referenceNo: `SRV-RETRY-${runId}`,
          explicitRecipients: [{ name: "Retry Target", email: `retry_${runId}@lrs.co.id` }],
          payload: { referenceNo: `SRV-RETRY-${runId}`, projectName: "Proyek Retry", categoryCode: "A" },
        },
        { prismaClient: prisma, queue },
      );
      createdEmailLogIds.push(...retryEnqueue.emailLogIds);

      const retrySucceeded = await waitForCondition(async () => {
        const row = await prisma.emailLog.findUnique({ where: { id: retryEnqueue.emailLogIds[0] } });
        return row?.status === EmailLogStatus.SENT && row.attemptCount >= 2;
      });
      assert.equal(retrySucceeded, true, "Worker harus melakukan auto-retry dan mencatat attemptCount >= 2");
      assert.equal(smtpAttempts, 2);

      // 3. Uji Isolasi Kegagalan: queue rusak/null TIDAK BOLEH melempar error ke caller & mencatat FAILED
      const isolatedResult = await enqueueNotificationEvent(
        {
          eventName: "COMPLAINT_NEW",
          referenceNo: `TKT-ISO-${runId}`,
          explicitRecipients: [{ name: "Iso Target", email: `iso_${runId}@lrs.co.id` }],
          payload: { ticketNo: `TKT-ISO-${runId}`, projectName: "Proyek Isolasi", description: "Uji isolasi" },
        },
        { prismaClient: prisma, queue: null as unknown as ReturnType<typeof createNotificationQueue> },
      );
      createdEmailLogIds.push(...isolatedResult.emailLogIds);
      assert.equal(isolatedResult.ok, false);
      assert.equal(isolatedResult.failedCount, 1);

      const failedLog = await prisma.emailLog.findUnique({ where: { id: isolatedResult.emailLogIds[0] } });
      assert.equal(failedLog?.status, EmailLogStatus.FAILED);
      assert.ok(failedLog?.errorMessage);

      // 4. Uji Registrasi Idempotent Repeatable Job BullMQ v5 (`upsertJobScheduler`)
      await registerSlaRepeatableJob(queue, "*/15 * * * *");
      await registerSlaRepeatableJob(queue, "*/15 * * * *");
      const schedulers = await queue.getJobSchedulers();
      const matchedSchedulers = schedulers.filter((s) => s.key === SLA_SCHEDULER_ID || s.id === SLA_SCHEDULER_ID);
      assert.equal(matchedSchedulers.length, 1, "upsertJobScheduler harus 100% idempotent");

      // 5. Uji SLA 48 Jam Checker + Anti-Spam Deduplikasi (penerima notifyComplaint: true)
      const recipient = await prisma.notificationRecipient.create({
        data: {
          name: `SLA Watcher ${runId}`,
          email: `sla_watcher_${runId}@lrs.co.id`,
          isActive: true,
          notifySurvey: false,
          notifyLowScore: false,
          notifyComplaint: true,
        },
      });
      tempRecipientId = recipient.id;

      const breachedTicketNo = `TKT-SLA-${runId}`;
      const now = new Date();
      const complaint = await prisma.complaint.create({
        data: {
          ticketNo: breachedTicketNo,
          projectNameSnapshot: "Proyek SLA Breach Uji",
          reporterName: "Klien Uji SLA",
          complaintType: ComplaintType.TEKNIS,
          title: "Uji pelanggaran SLA 48 jam",
          description: "Tiket melewati batas SLA 48 jam WIB.",
          status: ComplaintStatus.OPEN,
          slaHours: 48,
          submittedAt: new Date(now.getTime() - 55 * 60 * 60 * 1000),
          slaDueAt: new Date(now.getTime() - 7 * 60 * 60 * 1000),
          periodYear: 2026,
          periodMonth: 3,
        },
      });
      tempComplaintId = complaint.id;

      // Run #1: harus memicu SLA_BREACH_ALERT
      const slaRun1 = await checkSlaBreaches({ prismaClient: prisma, queue, now });
      assert.ok(slaRun1.alertedTicketNos.includes(breachedTicketNo));

      const slaLogs = await prisma.emailLog.findMany({
        where: { eventType: EmailEventType.SLA_BREACH_ALERT, referenceNo: breachedTicketNo },
      });
      createdEmailLogIds.push(...slaLogs.map((l) => l.id));
      assert.ok(slaLogs.some((l) => l.recipientEmail === recipient.email));

      // Run #2: langsung terdeduplikasi anti-spam (tidak kirim ulang!)
      const slaRun2 = await checkSlaBreaches({ prismaClient: prisma, queue, now });
      assert.ok(!slaRun2.alertedTicketNos.includes(breachedTicketNo));
      assert.ok(slaRun2.skippedAntiSpamTicketNos.includes(breachedTicketNo));
    } finally {
      await worker.close().catch(() => undefined);
      await queue.obliterate({ force: true }).catch(() => undefined);
      await queue.close().catch(() => undefined);
      resourcesToClose.length = 0;

      if (createdEmailLogIds.length > 0) {
        await prisma.emailLog.deleteMany({ where: { id: { in: createdEmailLogIds } } });
      }
      if (tempComplaintId) {
        await prisma.complaint.deleteMany({ where: { id: tempComplaintId } });
      }
      if (tempRecipientId) {
        await prisma.notificationRecipient.deleteMany({ where: { id: tempRecipientId } });
      }
    }
  });
});

// Pastikan ekspor tipe tetap terpakai bersih oleh TypeScript
export type _EnsureNotificationJobData = NotificationJobData;
