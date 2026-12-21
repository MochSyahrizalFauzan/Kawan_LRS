/**
 * CORE-03: Excel & Report Engine
 * Tanggung jawab:
 * - Parser import Excel historis multi-sheet PT LRS & template .xlsx bersih
 * - Deduplikasi & rollback batch terisolasi 100% (Survei vs Keluhan)
 * - Export Excel/PDF/CSV dengan sanitasi anti Formula Injection (=, +, -, @, \t, \r)
 */
export const CORE_EXCEL_REPORT_NAME = "CORE-03:excel-report" as const;

const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;

/**
 * Mencegah Spreadsheet Formula Injection (CSV/Excel Injection) pada nilai teks ekspor.
 */
export function sanitizeSpreadsheetCell(value: string): string {
  return FORMULA_PREFIX_REGEX.test(value) ? `'${value}` : value;
}
