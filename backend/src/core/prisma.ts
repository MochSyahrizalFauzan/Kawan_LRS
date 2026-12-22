import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
for (const candidate of [
  path.resolve(process.cwd(), ".env"),
  path.resolve(process.cwd(), "../.env"),
  path.resolve(currentDir, "../../.env"),
  path.resolve(currentDir, "../../../.env"),
  path.resolve(currentDir, "../../../../.env"),
]) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate, override: false });
  }
}

const globalForPrisma = globalThis as unknown as {
  kawanPrisma?: PrismaClient;
};

/**
 * Singleton PrismaClient (MySQL 8 — utf8mb4_unicode_ci) untuk digunakan HANYA oleh
 * lapisan `*.repository.ts` dan utilitas di `src/core/`.
 * Controller DILARANG mengimpor file ini secara langsung.
 *
 * Catatan Audit Hard-Lock:
 * Data pada `survey_responses` TIDAK BOLEH dihapus permanen dari aplikasi,
 * kecuali mekanisme rollback batch impor terisolasi yang dicatat di `audit_logs`.
 */
export const prisma: PrismaClient =
  globalForPrisma.kawanPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "production" ? ["error"] : ["warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.kawanPrisma = prisma;
}

/**
 * Memverifikasi konektivitas ke database MySQL aktif dengan query ringan `SELECT 1`.
 */
export async function checkDatabaseConnection(client: PrismaClient = prisma): Promise<boolean> {
  await client.$queryRaw`SELECT 1`;
  return true;
}

/**
 * Menutup pool koneksi Prisma dengan aman (graceful shutdown / pengujian).
 */
export async function disconnectPrisma(client: PrismaClient = prisma): Promise<void> {
  await client.$disconnect();
}
