/**
 * MOD-04 Repository — Manajemen keluhan (Tabel & Kanban SLA 48 jam), RCA/CAPA, dan import/rollback keluhan
 * Lapisan akses Prisma ORM murni & transaksi database.
 * DILARANG diimpor oleh modul lain (hanya diakses oleh complaints.service.ts).
 */
export class ComplaintsRepository {
  readonly moduleCode = "MOD-04" as const;
}