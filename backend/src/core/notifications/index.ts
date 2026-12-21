/**
 * CORE-05: Asynchronous Notifications (BullMQ + Redis) & SLA 48 Jam Checker
 * - Multi-driver mailer (`log`, `smtp` via nodemailer, `resend` & `mailtarget` via native fetch)
 * - 5 template email bersih (SURVEY_NEW, SURVEY_LOW_SCORE, COMPLAINT_NEW, TEST_EMAIL, SLA_BREACH_ALERT)
 * - BullMQ v5 Queue & Worker dengan auto-retry + exponential backoff + pencatatan `email_logs`
 * - Isolasi kegagalan penuh (non-blocking) & SLA 48 jam repeatable job (`upsertJobScheduler`) anti-spam
 */
export const CORE_NOTIFICATIONS_NAME = "CORE-05:notifications" as const;

export * from "./templates.js";
export * from "./drivers.js";
export * from "./queue.js";
export * from "./sla-checker.js";
