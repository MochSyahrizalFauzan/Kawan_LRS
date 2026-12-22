import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { HealthResponseSchema, SYSTEM_TIMEZONE } from "@kawan-lrs/shared";
import { getWibTimestampParts } from "./core/auth-security/index.js";
import { checkDatabaseConnection } from "./core/prisma.js";
import { ensureRedisConnected } from "./core/redis.js";
import { createAnalyticsRouter } from "./modules/analytics/analytics.routes.js";
import { createComplaintsRouter } from "./modules/complaints/complaints.routes.js";
import { createMasterDataRouter } from "./modules/master-data/master-data.routes.js";
import {
  createPublicPortalRouter,
  type PublicPortalRouterOptions,
} from "./modules/public-portal/public-portal.routes.js";
import { createQrLinksRouter, type QrLinksRouterOptions } from "./modules/qr-links/qr-links.routes.js";
import {
  createAuditLogsRouter,
  createAuthRouter,
  createRbacRouter,
  type AuthRouterOptions,
} from "./modules/rbac-audit/rbac-audit.routes.js";
import {
  createSettingsRouter,
  type SettingsRouterOptions,
} from "./modules/settings/settings.routes.js";
import { createSurveysRouter } from "./modules/surveys/surveys.routes.js";

function parseAllowedOrigins(rawOrigin?: string): string[] {
  const source = (rawOrigin ?? process.env.CORS_ORIGIN ?? "http://localhost:3000").trim();
  const parsed = source
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return parsed.length > 0 ? parsed : ["http://localhost:3000"];
}

function resolveTrustProxy(raw?: string): boolean | number | string {
  const val = (raw ?? process.env.TRUST_PROXY ?? "1").trim().toLowerCase();
  if (val === "false" || val === "0" || val === "off") {
    return false;
  }
  if (val === "true" || val === "on") {
    return true;
  }
  const num = Number.parseInt(val, 10);
  if (Number.isInteger(num) && num >= 0) {
    return num;
  }
  return 1;
}

export interface CreateAppOptions {
  readonly authRouterOptions?: AuthRouterOptions;
  readonly qrLinksRouterOptions?: QrLinksRouterOptions;
  readonly publicPortalRouterOptions?: PublicPortalRouterOptions;
  readonly settingsRouterOptions?: SettingsRouterOptions;
  readonly trustProxy?: boolean | number | string;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const allowedOrigins = parseAllowedOrigins();

  app.set("trust proxy", options.trustProxy ?? resolveTrustProxy());
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Izinkan request non-browser / same-origin (mis. curl, healthcheck, test) atau origin terdaftar
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      exposedHeaders: ["Content-Disposition"],
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    const payload = HealthResponseSchema.parse({
      status: "ok",
      service: "kawan-lrs-backend",
      timezone: SYSTEM_TIMEZONE,
      timestampWib: getWibTimestampParts().isoWib,
    });
    res.status(200).json(payload);
  });

  app.get("/api/health/ready", async (_req: Request, res: Response) => {
    const [mysqlOk, redisOk] = await Promise.all([
      checkDatabaseConnection().catch(() => false),
      ensureRedisConnected().catch(() => false),
    ]);

    const ready = Boolean(mysqlOk && redisOk);
    res.status(ready ? 200 : 503).json({
      status: ready ? "ready" : "degraded",
      service: "kawan-lrs-backend",
      timezone: SYSTEM_TIMEZONE,
      timestampWib: getWibTimestampParts().isoWib,
      checks: {
        mysql: mysqlOk ? "ok" : "error",
        redis: redisOk ? "ok" : "error",
      },
    });
  });

  // Fase 2A — Autentikasi Admin & MOD-08 (RBAC Dinamis + Audit Trail Global)
  app.use("/api/auth", createAuthRouter(undefined, options.authRouterOptions));
  app.use("/api/rbac", createRbacRouter());
  app.use("/api/audit-logs", createAuditLogsRouter());

  // Fase 2B — MOD-06 (Master Proyek & Personel) & MOD-05 (Generator QR & Tracking)
  app.use("/api/master-data", createMasterDataRouter());
  app.use("/api/qr-links", createQrLinksRouter(undefined, options.qrLinksRouterOptions));

  // Fase 2C — MOD-01 (Portal Publik Zero-Login: Gateway, Survei & Keluhan Satu Arah)
  app.use("/api/public", createPublicPortalRouter(undefined, options.publicPortalRouterOptions));

  // Fase 2D — MOD-03 (Data Survei, Matriks CSI & Import/Rollback) & MOD-02 (Dashboard Analitik)
  app.use("/api/surveys", createSurveysRouter());
  app.use("/api/analytics", createAnalyticsRouter());

  // Fase 2E — MOD-04 (Keluhan, Kanban SLA 48 Jam & RCA/CAPA) & MOD-07 (Pengaturan & Notifikasi)
  app.use("/api/complaints", createComplaintsRouter());
  app.use("/api/settings", createSettingsRouter(undefined, options.settingsRouterOptions));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: "NOT_FOUND",
      message: "Endpoint tidak ditemukan.",
    });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    void _next;
    const isProd = process.env.NODE_ENV === "production";
    if (isProd) {
      console.error("[kawan-lrs:backend] Unhandled error:", err.name || "Error", err.message);
    } else {
      console.error("[kawan-lrs:backend] Unhandled error:", err);
    }
    res.status(500).json({
      error: "INTERNAL_SERVER_ERROR",
      message: "Terjadi kesalahan internal pada server.",
    });
  });

  return app;
}
