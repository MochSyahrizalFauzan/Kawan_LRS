/**
 * CORE-02: CSI Calculation Engine & Redis Cache
 * - Perhitungan murni Distribusi 1–5, I, S, GAP (S - I), I x S, CSI per kategori (A/B/C),
 *   CSI per proyek, CSI Total (%), dan predikat mutu (100% paritas legacy csi-engine.js)
 * - Filter periode bulan–tahun WIB (Asia/Jakarta) termasuk rentang lintas tahun
 * - Caching & invalidasi Redis otomatis dengan graceful fallback ke MySQL
 */
export const CORE_CSI_ENGINE_NAME = "CORE-02:csi-engine" as const;

export * from "./calculator.js";
export * from "./cache.js";
export * from "./service.js";
