import "dotenv/config";
import { SYSTEM_ROLES, PERMISSION_CATALOG, SYSTEM_TIMEZONE } from "@kawan-lrs/shared";

/**
 * Entrypoint seed database idempotent (Fase 0 Bootstrap).
 * Pada Fase 1, fungsi ini akan menjalankan upsert untuk:
 * - 5 peran bawaan (SYSTEM_ROLES)
 * - 31 permission key (PERMISSION_CATALOG) & default role_permissions
 * - Akun Super Admin awal (Dep. SI) & system settings (target CSI, TZ WIB)
 */
async function main(): Promise<void> {
  process.env.TZ = SYSTEM_TIMEZONE;

  console.info(
    `[kawan-lrs:seed] Bootstrap ready — ${SYSTEM_ROLES.length} roles, ${PERMISSION_CATALOG.length} permissions configured (TZ=${SYSTEM_TIMEZONE}).`,
  );
}

main().catch((error: unknown) => {
  console.error("[kawan-lrs:seed] Failed:", error);
  process.exitCode = 1;
});
