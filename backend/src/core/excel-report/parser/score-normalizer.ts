import { INDICATOR_CODES, type SurveyCategoryCode } from "@kawan-lrs/shared";
import { formatWibDate } from "../sanitize.js";
import { cleanStr, EMPTY_PLACEHOLDERS, getCell } from "./types.js";

const VALID_INDICATOR_SET = new Set<string>(INDICATOR_CODES);

export interface ScoreColumnRef {
  readonly idx: number;
  readonly type: "imp" | "sat";
  readonly code: string;
}

export interface ScorePair {
  imp: number | null;
  sat: number | null;
}

export interface SanitizedScore {
  readonly value: number | null;
  readonly status: "valid" | "empty" | "ignored_zero" | "ignored_placeholder" | "clamped";
  readonly raw: unknown;
}

export function sanitizeScoreValue(val: unknown): SanitizedScore {
  if (val === null || val === undefined || val === "") {
    return { value: null, status: "empty", raw: val };
  }

  if (typeof val === "number") {
    return normalizeNumericScore(val, val);
  }

  const str = cleanStr(val);
  if (EMPTY_PLACEHOLDERS.has(str.toLowerCase())) {
    return { value: null, status: "ignored_placeholder", raw: val };
  }

  const numStr = str.replace(",", ".");
  if (/^[+-]?\d+(?:\.\d+)?$/.test(numStr)) {
    return normalizeNumericScore(Number(numStr), val);
  }

  return { value: null, status: "ignored_placeholder", raw: val };
}

function normalizeNumericScore(num: number, raw: unknown): SanitizedScore {
  if (!Number.isFinite(num)) return { value: null, status: "ignored_placeholder", raw };
  if (num === 0) return { value: null, status: "ignored_zero", raw };
  const rounded = Math.round(num);
  if (rounded < 1 || rounded > 5) {
    return { value: Math.min(5, Math.max(1, rounded)), status: "clamped", raw };
  }
  return { value: rounded, status: "valid", raw };
}

export function parseScoreHeader(rawHeader: unknown): { type: "imp" | "sat"; code: string } | null {
  const clean = cleanStr(rawHeader).toLowerCase();
  if (!clean) return null;

  let type: "imp" | "sat" | null = null;
  if (/\b(kpt|kepentingan|imp|importance)\b/.test(clean) || /^kpt[_\s-]?/.test(clean)) {
    type = "imp";
  } else if (/\b(kps|kepuasan|sat|satisfaction)\b/.test(clean) || /^kps[_\s-]?/.test(clean)) {
    type = "sat";
  }
  if (!type) return null;

  const match =
    clean.match(/\b([abcd])\s*[-_.]?\s*(\d{1,2})\b/i) ??
    clean.match(/(?:kpt|kps|imp|sat)[_\s-]*([abcd])(\d{1,2})\b/i);
  if (!match) return null;

  return {
    type,
    code: `${match[1].toUpperCase()}${Number.parseInt(match[2], 10)}`,
  };
}

export function extractRowRawScores(params: {
  readonly row: readonly unknown[];
  readonly scoreCols: readonly ScoreColumnRef[];
  readonly excelRowNum: number;
  readonly clampedExamples: string[];
}): { readonly rawScores: Map<string, ScorePair>; readonly hasAnyScore: boolean; readonly clampedCount: number } {
  const rawScores = new Map<string, ScorePair>();
  let hasAnyScore = false;
  let clampedCount = 0;

  for (const sc of params.scoreCols) {
    const res = sanitizeScoreValue(getCell(params.row, sc.idx));
    if (res.status === "clamped") {
      clampedCount += 1;
      if (params.clampedExamples.length < 5) {
        const prefix = sc.type === "imp" ? "Kpt" : "Kps";
        params.clampedExamples.push(`Baris ${params.excelRowNum}: ${prefix} ${sc.code} "${String(res.raw)}" -> ${res.value}`);
      }
    }
    if (res.value === null) continue;

    hasAnyScore = true;
    const pair = rawScores.get(sc.code) ?? { imp: null, sat: null };
    pair[sc.type] = res.value;
    rawScores.set(sc.code, pair);
  }

  return { rawScores, hasAnyScore, clampedCount };
}

/**
 * Pemetaan indikator historis: D1–D4 -> B8–B11 dan (jika skema lama C1–C6) C6 -> C5.
 */
export function mapLegacyScoreCodes(
  rawScores: ReadonlyMap<string, ScorePair>,
  hasLegacyC6: boolean,
): { readonly mapped: Map<string, ScorePair>; readonly usedDToB: boolean; readonly usedC6ToC5: boolean } {
  const mapped = new Map<string, ScorePair>();
  let usedDToB = false;
  let usedC6ToC5 = false;

  for (const [origCode, pair] of rawScores.entries()) {
    let targetCode = origCode;
    if (/^D[1-4]$/.test(origCode)) {
      targetCode = `B${7 + Number.parseInt(origCode.slice(1), 10)}`;
      usedDToB = true;
    } else if (hasLegacyC6 && origCode === "C5") {
      continue;
    } else if (hasLegacyC6 && origCode === "C6") {
      targetCode = "C5";
      usedC6ToC5 = true;
    }

    if (!VALID_INDICATOR_SET.has(targetCode)) continue;
    const existingPair = mapped.get(targetCode) ?? { imp: null, sat: null };
    if (pair.imp !== null) existingPair.imp = pair.imp;
    if (pair.sat !== null) existingPair.sat = pair.sat;
    mapped.set(targetCode, existingPair);
  }

  return { mapped, usedDToB, usedC6ToC5 };
}

export function parseLowScoreReasonsMap(rawReasonText: string): Map<string, string> {
  const map = new Map<string, string>();
  const text = cleanStr(rawReasonText);
  if (!text) return map;

  for (const part of text.split(/[;\n]+/)) {
    const m = part.trim().match(/^([ABC]\d{1,2})\s*[:-]\s*(.+)$/i);
    if (m) {
      map.set(m[1].toUpperCase(), m[2].trim());
    }
  }
  return map;
}

export function buildSurveyDuplicateKey(params: {
  readonly clientName: string;
  readonly projectName: string;
  readonly category: SurveyCategoryCode;
  readonly submittedAt: Date;
}): string {
  return [
    params.clientName.trim().toLowerCase(),
    params.projectName.trim().toLowerCase(),
    params.category,
    formatWibDate(params.submittedAt),
  ].join("::");
}

export function buildComplaintDuplicateKey(params: {
  readonly projectName: string;
  readonly description: string;
  readonly periodYear: number;
}): string {
  return [
    params.projectName.trim().toLowerCase(),
    params.description.trim().toLowerCase().replace(/\s+/g, " "),
    String(params.periodYear),
  ].join("::");
}

export function normalizeComplaintType(raw: string, strict: boolean): "TEKNIS" | "NON_TEKNIS" | null {
  const val = raw.trim().toLowerCase().replace(/[\s\-_]+/g, " ");
  if (!val) return strict ? null : "TEKNIS";
  if (
    val === "non teknis" ||
    val === "nonteknis" ||
    (!strict && (val.includes("non") || val.includes("admin") || val.includes("layanan")))
  ) {
    return "NON_TEKNIS";
  }
  return val === "teknis" || !strict ? "TEKNIS" : null;
}

export function normalizeComplaintStatus(raw: string, strict: boolean): "OPEN" | "IN_PROGRESS" | "RESOLVED" | null {
  const val = raw.trim().toLowerCase().replace(/[\s\-_]+/g, " ");
  if (!val) return strict ? null : "OPEN";
  if (val.includes("close") || val.includes("selesai") || val.includes("resolv") || val === "done") {
    return "RESOLVED";
  }
  if (val.includes("prog") || val.includes("proses")) {
    return "IN_PROGRESS";
  }
  if (val === "open" || val.includes("baru")) {
    return "OPEN";
  }
  return strict ? null : "OPEN";
}

export function normalizeComplaintUrgency(raw: string): "RENDAH" | "SEDANG" | "TINGGI" | "KRITIS" {
  const val = raw.trim().toLowerCase();
  if (val.includes("kritis") || val.includes("critical")) return "KRITIS";
  if (val.includes("tinggi") || val.includes("high")) return "TINGGI";
  if (val.includes("rendah") || val.includes("low")) return "RENDAH";
  return "SEDANG";
}
