const FORMULA_PREFIX_REGEX = /^[=+\-@\t\r]/;
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Mencegah Spreadsheet Formula Injection (CSV/Excel Injection) pada nilai teks ekspor.
 * Meng-escape awalan `=`, `+`, `-`, `@`, `\t`, atau `\r` dengan apostrof `'`.
 */
export function sanitizeSpreadsheetCell(value: string): string {
  return FORMULA_PREFIX_REGEX.test(value) ? `'${value}` : value;
}

/**
 * Menyanitasi nilai sel sembarang untuk penulisan aman ke ExcelJS atau CSV.
 */
export function sanitizeSpreadsheetValue(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) {
    return formatWibDateTime(value);
  }
  return sanitizeSpreadsheetCell(String(value));
}

function toWibShiftedDate(input: Date | string | null | undefined): Date | null {
  if (!input) return null;
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getTime() + WIB_OFFSET_MS);
}

const pad2 = (n: number): string => String(n).padStart(2, "0");

/**
 * Memformat tanggal ke `YYYY-MM-DD` pada zona waktu WIB (`Asia/Jakarta`).
 */
export function formatWibDate(input: Date | string | null | undefined): string {
  const shifted = toWibShiftedDate(input);
  if (!shifted) return "";
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

/**
 * Memformat jam ke `HH:mm` pada zona waktu WIB (`Asia/Jakarta`).
 */
export function formatWibTime(input: Date | string | null | undefined): string {
  const shifted = toWibShiftedDate(input);
  if (!shifted) return "";
  return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
}

/**
 * Memformat tanggal & waktu lengkap ke `YYYY-MM-DD HH:mm:ss WIB`.
 */
export function formatWibDateTime(input: Date | string | null | undefined): string {
  const shifted = toWibShiftedDate(input);
  if (!shifted) return "";
  return (
    `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())} ` +
    `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}:${pad2(shifted.getUTCSeconds())} WIB`
  );
}

function escapeCsvField(raw: unknown): string {
  const sanitized = sanitizeSpreadsheetValue(raw);
  if (sanitized === null) {
    return "";
  }
  const str = String(sanitized);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Menghasilkan konten CSV RFC 4180 yang terlindungi dari Formula Injection.
 */
export function toSafeCsv(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[],
  options: { includeBom?: boolean } = {},
): string {
  const includeBom = options.includeBom ?? true;
  const lines: string[] = [
    headers.map((h) => escapeCsvField(h)).join(","),
    ...rows.map((row) => row.map((cell) => escapeCsvField(cell)).join(",")),
  ];
  const body = lines.join("\r\n");
  return includeBom ? `\uFEFF${body}` : body;
}

function detectCsvDelimiter(text: string): "," | ";" {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  let inQuotes = false;
  let commaCount = 0;
  let semicolonCount = 0;

  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ",") commaCount += 1;
      if (ch === ";") semicolonCount += 1;
    }
  }

  return semicolonCount > commaCount ? ";" : ",";
}

/**
 * Parser CSV RFC 4180 (mendukung UTF-8 BOM, kutipan ganda, newline dalam kutipan,
 * serta auto-deteksi pemisah `,` atau `;` yang umum di Excel regional Indonesia).
 */
export function parseCsvToAoa(input: Buffer | string): string[][] {
  let text = typeof input === "string" ? input : input.toString("utf8");
  if (text.startsWith("\uFEFF")) {
    text = text.slice(1);
  }
  if (text.trim().length === 0) {
    return [];
  }

  const delimiter = detectCsvDelimiter(text);
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else if (ch === "\n") {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}
