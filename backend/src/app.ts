import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { HealthResponseSchema, SYSTEM_TIMEZONE } from "@kawan-lrs/shared";

function formatWibIso(date: Date = new Date()): string {
  const wibMs = date.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())}T${pad(wib.getUTCHours())}:${pad(wib.getUTCMinutes())}:${pad(wib.getUTCSeconds())}+07:00`;
}

export function createApp(): Express {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    const payload = HealthResponseSchema.parse({
      status: "ok",
      service: "kawan-lrs-backend",
      timezone: SYSTEM_TIMEZONE,
      timestampWib: formatWibIso(),
    });
    res.status(200).json(payload);
  });

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: "NOT_FOUND",
      message: "Endpoint tidak ditemukan.",
    });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    void _next;
    console.error("[kawan-lrs:backend] Unhandled error:", err.message);
    res.status(500).json({
      error: "INTERNAL_SERVER_ERROR",
      message: "Terjadi kesalahan internal pada server.",
    });
  });

  return app;
}
