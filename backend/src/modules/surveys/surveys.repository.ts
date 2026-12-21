/**
 * MOD-03 Repository — Rekap responden survei, sorotan skor < 4, edit metadata, dan import/rollback survei
 * Lapisan akses Prisma ORM murni & transaksi database.
 * DILARANG diimpor oleh modul lain (hanya diakses oleh surveys.service.ts).
 */
export class SurveysRepository {
  readonly moduleCode = "MOD-03" as const;
}