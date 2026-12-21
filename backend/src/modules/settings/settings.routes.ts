import { Router } from "express";
import {
  createIpRateLimiter,
  requireAuth,
  requirePermission,
} from "../../core/auth-security/index.js";
import { SettingsController } from "./settings.controller.js";

export interface SettingsRouterOptions {
  readonly testEmailRateLimitMax?: number;
  readonly useMemoryRateLimit?: boolean;
}

/**
 * MOD-07 Routes (`/api/settings/*`):
 * - `GET /` (`settings.system.manage | settings.notifications.manage`)
 * - `PATCH /` (`settings.system.manage | settings.notifications.manage`, validasi granular per field)
 * - `GET/POST/PATCH/DELETE /recipients(/:id)` (`settings.notifications.manage`)
 * - `POST /email/test` (IP Rate Limiter + `settings.notifications.manage`)
 * - `GET/DELETE /email-logs` (`settings.notifications.manage`)
 * - `GET /notifications/bell` & `POST /notifications/bell/read` (`requireAuth`, difilter per izin)
 */
export function createSettingsRouter(
  controller: SettingsController = new SettingsController(),
  options: SettingsRouterOptions = {},
): Router {
  const router = Router();

  const testEmailLimiter = createIpRateLimiter({
    keyPrefix: "kawan:rl:settings-test-email",
    windowMs: 60 * 1000,
    maxRequests: options.testEmailRateLimitMax ?? 10,
    redisClient: options.useMemoryRateLimit ? null : undefined,
  });

  router.get(
    "/",
    requireAuth(),
    requirePermission(["settings.system.manage", "settings.notifications.manage"], "any"),
    controller.getSystemSettings,
  );
  router.patch(
    "/",
    requireAuth(),
    requirePermission(["settings.system.manage", "settings.notifications.manage"], "any"),
    controller.updateSystemSettings,
  );

  router.get(
    "/recipients",
    requireAuth(),
    requirePermission("settings.notifications.manage"),
    controller.listRecipients,
  );
  router.post(
    "/recipients",
    requireAuth(),
    requirePermission("settings.notifications.manage"),
    controller.createRecipient,
  );
  router.patch(
    "/recipients/:id",
    requireAuth(),
    requirePermission("settings.notifications.manage"),
    controller.updateRecipient,
  );
  router.delete(
    "/recipients/:id",
    requireAuth(),
    requirePermission("settings.notifications.manage"),
    controller.deleteRecipient,
  );

  router.post(
    "/email/test",
    requireAuth(),
    requirePermission("settings.notifications.manage"),
    testEmailLimiter,
    controller.sendTestEmail,
  );

  router.get(
    "/email-logs",
    requireAuth(),
    requirePermission("settings.notifications.manage"),
    controller.listEmailLogs,
  );
  router.delete(
    "/email-logs",
    requireAuth(),
    requirePermission("settings.notifications.manage"),
    controller.purgeEmailLogs,
  );

  router.get("/notifications/bell", requireAuth(), controller.getBellNotifications);
  router.post("/notifications/bell/read", requireAuth(), controller.markBellNotificationsRead);

  return router;
}
