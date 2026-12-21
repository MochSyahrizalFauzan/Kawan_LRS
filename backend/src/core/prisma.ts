import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  kawanPrisma?: PrismaClient;
};

/**
 * Singleton PrismaClient untuk digunakan HANYA oleh lapisan `*.repository.ts`
 * dan utilitas transaksi di `src/core/`. Controller DILARANG mengimpor file ini.
 */
export const prisma: PrismaClient = globalForPrisma.kawanPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.kawanPrisma = prisma;
}
