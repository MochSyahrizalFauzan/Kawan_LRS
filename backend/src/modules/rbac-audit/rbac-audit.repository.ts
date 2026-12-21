/**
 * MOD-08 Repository — User provisioning, 5 role + custom role, 31 permission, Anti-Lockout, dan Audit Trail
 * Lapisan akses Prisma ORM murni & transaksi database.
 * DILARANG diimpor oleh modul lain (hanya diakses oleh rbac-audit.service.ts).
 */
export class RbacAuditRepository {
  readonly moduleCode = "MOD-08" as const;
}