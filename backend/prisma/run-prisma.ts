import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(currentDir, "../../.env");
const backendEnvPath = path.resolve(currentDir, "../.env");

// Muat .env root monorepo terlebih dahulu (tanpa menimpa env shell/container yang sudah ada)
if (existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath, override: false });
}
if (existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath, override: false });
}

const require = createRequire(import.meta.url);
const prismaEntrypoint = require.resolve("prisma/build/index.js");
const prismaArgs = process.argv.slice(2);

const result = spawnSync(process.execPath, [prismaEntrypoint, ...prismaArgs], {
  cwd: path.resolve(currentDir, ".."),
  stdio: "inherit",
  env: process.env,
});

if (result.error) {
  console.error("[kawan-lrs:prisma] Gagal menjalankan Prisma CLI:", result.error);
  process.exit(1);
}

process.exit(result.status ?? 0);
