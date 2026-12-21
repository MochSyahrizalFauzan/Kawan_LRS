import "dotenv/config";
import { SYSTEM_TIMEZONE } from "@kawan-lrs/shared";
import { createApp } from "./app.js";

process.env.TZ = SYSTEM_TIMEZONE;

const port = Number(process.env.BACKEND_PORT ?? process.env.PORT ?? 4000);
const app = createApp();

const server = app.listen(port, () => {
  console.info(
    `[kawan-lrs:backend] Listening on http://localhost:${port} (TZ=${process.env.TZ})`,
  );
});

function shutdown(signal: string): void {
  console.info(`[kawan-lrs:backend] Received ${signal}, shutting down gracefully...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
