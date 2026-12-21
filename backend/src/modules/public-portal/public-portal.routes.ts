import { Router } from "express";
import {
  createHoneypotMiddleware,
  createIdempotencyKeyMiddleware,
  createIpRateLimiter,
  createMinFillTimeMiddleware,
  createTurnstileMiddleware,
  type MinFillTimeOptions,
  type RateLimiterOptions,
  type TurnstileVerifyOptions,
} from "../../core/auth-security/index.js";
import { parseOptionalMultipart } from "./multipart-parser.js";
import { PublicPortalController } from "./public-portal.controller.js";

export interface PublicPortalRouterOptions {
  readonly contextRateLimit?: Partial<RateLimiterOptions>;
  readonly submitRateLimit?: Partial<RateLimiterOptions>;
  readonly minFillTime?: MinFillTimeOptions;
  readonly turnstile?: TurnstileVerifyOptions;
}

/**
 * Router MOD-01 Portal Publik Zero-Login (`/api/public/*`).
 */
export function createPublicPortalRouter(
  controller: PublicPortalController = new PublicPortalController(),
  options: PublicPortalRouterOptions = {},
): Router {
  const router = Router();

  const contextLimiter = createIpRateLimiter({
    windowMs: options.contextRateLimit?.windowMs ?? 60 * 1000,
    maxRequests: options.contextRateLimit?.maxRequests ?? 120,
    keyPrefix: options.contextRateLimit?.keyPrefix ?? "kawan:rl:public-ctx",
    redisClient: options.contextRateLimit?.redisClient,
  });

  const submitLimiter = createIpRateLimiter({
    windowMs: options.submitRateLimit?.windowMs ?? 15 * 60 * 1000,
    maxRequests: options.submitRateLimit?.maxRequests ?? 30,
    keyPrefix: options.submitRateLimit?.keyPrefix ?? "kawan:rl:public-submit",
    redisClient: options.submitRateLimit?.redisClient,
  });

  const honeypotGuard = createHoneypotMiddleware("honeypot");
  const minFillGuard = createMinFillTimeMiddleware(options.minFillTime);
  const turnstileGuard = createTurnstileMiddleware(options.turnstile);
  const idempotencyGuard = createIdempotencyKeyMiddleware({ required: true });

  router.get("/_status", controller.getStatus);
  router.get("/context", contextLimiter, controller.getContext);

  router.post(
    "/surveys",
    submitLimiter,
    idempotencyGuard,
    honeypotGuard,
    minFillGuard,
    turnstileGuard,
    controller.submitSurvey,
  );

  router.post(
    "/complaints",
    submitLimiter,
    idempotencyGuard,
    parseOptionalMultipart(),
    honeypotGuard,
    minFillGuard,
    turnstileGuard,
    controller.submitComplaint,
  );

  return router;
}
