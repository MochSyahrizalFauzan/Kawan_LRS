import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import { prisma as defaultPrisma } from "../src/core/prisma.js";
import { readLegacyJsonBundle, type LegacyMigrationSummary } from "./legacy-migration/readers.js";
import {
  upsertLegacyPersonnel,
  upsertLegacyProjects,
  upsertLegacyQrLinks,
  upsertLegacyRecipients,
} from "./legacy-migration/upserters.js";

export type { LegacyMigrationSummary };

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(currentDir, "../../.env");
const backendEnvPath = path.resolve(currentDir, "../.env");

if (existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath, override: false });
}
if (existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath, override: false });
}

/**
 * Migrasi idempoten (`upsert`) data JSON prototipe Fase 1 dari
 * `legacy-laravel/prototype_survey_LRS/storage/app/private/` (READ-ONLY) ke MySQL 8.
 * Aman dijalankan berulang kali dan melakukan graceful skip jika folder/file tidak tersedia.
 */
export async function migrateLegacyJsonData(
  options: {
    readonly sourceDir?: string;
    readonly dryRun?: boolean;
    readonly prismaClient?: PrismaClient;
  } = {},
): Promise<LegacyMigrationSummary> {
  const defaultDir = path.resolve(
    currentDir,
    "../../legacy-laravel/prototype_survey_LRS/storage/app/private",
  );
  const sourceDir = options.sourceDir ? path.resolve(options.sourceDir) : defaultDir;
  const dryRun = Boolean(options.dryRun);
  const db = options.prismaClient ?? defaultPrisma;

  if (!existsSync(sourceDir)) {
    return {
      sourceDir,
      dryRun,
      skippedMissingDir: true,
      projectsUpserted: 0,
      personnelUpserted: 0,
      qrLinksUpserted: 0,
      recipientsUpserted: 0,
      warnings: [`Direktori legacy tidak ditemukan (${sourceDir}); migrasi dilewati secara aman.`],
    };
  }

  const bundle = readLegacyJsonBundle(sourceDir);
  const projRes = await upsertLegacyProjects({ db, projects: bundle.projects, dryRun });
  const persRes = await upsertLegacyPersonnel({ db, personnel: bundle.personnel, dryRun });
  const qrLinksUpserted = await upsertLegacyQrLinks({
    db,
    qrEntries: bundle.qrEntries,
    projectIdByCode: projRes.projectIdByCode,
    projectIdByName: projRes.projectIdByName,
    personnelIdByName: persRes.personnelIdByName,
    dryRun,
  });
  const recipientsUpserted = await upsertLegacyRecipients({
    db,
    recipients: bundle.recipients,
    dryRun,
  });

  return {
    sourceDir,
    dryRun,
    skippedMissingDir: false,
    projectsUpserted: projRes.count,
    personnelUpserted: persRes.count,
    qrLinksUpserted,
    recipientsUpserted,
    warnings: bundle.warnings,
  };
}

// CLI execution entrypoint
const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(fileURLToPath(import.meta.url)).toLowerCase();

if (isDirectExecution) {
  const args = process.argv.slice(2);
  const dryRun =
    args.includes("--dry-run") || process.env.DRY_RUN === "true" || process.env.DRY_RUN === "1";
  const dirArg = args.find((a) => a.startsWith("--dir="));
  const sourceDir = dirArg ? dirArg.slice("--dir=".length) : undefined;

  migrateLegacyJsonData({ sourceDir, dryRun })
    .then((summary) => {
      console.info(
        `[kawan-lrs:migrate-legacy] ${summary.dryRun ? "DRY-RUN" : "COMPLETED"} — ` +
          `projects=${summary.projectsUpserted}, personnel=${summary.personnelUpserted}, ` +
          `qrLinks=${summary.qrLinksUpserted}, recipients=${summary.recipientsUpserted}` +
          (summary.skippedMissingDir ? " (source dir not found, skipped gracefully)" : ""),
      );
      for (const w of summary.warnings) {
        console.warn(`[kawan-lrs:migrate-legacy] Warning: ${w}`);
      }
    })
    .catch((err) => {
      console.error("[kawan-lrs:migrate-legacy] Migration failed:", err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await defaultPrisma.$disconnect();
    });
}
