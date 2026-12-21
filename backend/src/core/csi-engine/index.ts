/**
 * CORE-02: CSI Calculation Engine & Redis Cache
 * Tanggung jawab:
 * - Perhitungan Distribusi 1–5, I, S, GAP (S - I), I x S, CSI per kategori, CSI proyek, CSI Total
 * - Filter periode bulan–tahun berbasis WIB (Asia/Jakarta)
 * - Caching & invalidasi Redis otomatis saat mutasi/import/rollback survei
 */
export const CORE_CSI_ENGINE_NAME = "CORE-02:csi-engine" as const;
