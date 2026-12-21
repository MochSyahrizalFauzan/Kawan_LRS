import { Router } from "express";
import {
  createIpRateLimiter,
  requireAuth,
  requirePermission,
  type RateLimiterOptions,
} from "../../core/auth-security/index.js";
import { QrLinksController } from "./qr-links.controller.js";

export interface QrLinksRouterOptions {
  readonly resolveRateLimit?: Partial<RateLimiterOptions>;
}

/**
 * Router MOD-05 QR Code & Tautan Proyek (`/api/qr-links/*`).
 * Endpoint publik `GET /resolve/:shortCode` (Zero-Login + IP Rate Limiter)
 * dipasang sebelum `requireAuth()`.
 */
export function createQrLinksRouter(
  controller: QrLinksController = new QrLinksController(),
  options: QrLinksRouterOptions = {},
): Router {
  const router = Router();

  const resolveLimiter = createIpRateLimiter({
    windowMs: options.resolveRateLimit?.windowMs ?? 60 * 1000,
    maxRequests: options.resolveRateLimit?.maxRequests ?? 60,
    keyPrefix: options.resolveRateLimit?.keyPrefix ?? "kawan:rl:qr-resolve",
    redisClient: options.resolveRateLimit?.redisClient,
  });

  // Publik Zero-Login Resolver
  router.get("/resolve/:shortCode", resolveLimiter, controller.resolvePublic);

  // Rute Admin Terproteksi
  router.use(requireAuth());

  router.get("/_status", controller.getStatus);
  router.get("/", requirePermission("qr.view"), controller.listQrLinks);
  router.post("/", requirePermission("qr.create"), controller.createQrLink);
  router.get("/:id/qr-svg", requirePermission("qr.view"), controller.getQrSvg);
  router.get("/:id/card-png", requirePermission("qr.download"), controller.getQrCardPng);
  router.get("/:id/logs", requirePermission("qr.view"), controller.listScanLogs);
  router.post(
    "/:id/revoke",
    requirePermission(["qr.create", "qr.delete"], "any"),
    controller.revokeQrLink,
  );
  router.delete("/:id", requirePermission("qr.delete"), controller.deleteQrLink);

  return router;
}
