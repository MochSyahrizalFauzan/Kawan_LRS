import { toWibPeriod } from "../../csi-engine/index.js";
import { cleanStr, EMPTY_PLACEHOLDERS, type ParsedDateInfo } from "./types.js";

export interface BuildWibDateParams {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour?: number;
  readonly min?: number;
  readonly sec?: number;
  readonly precision?: "exact" | "date_only" | "year_only";
}

interface TimeOverride {
  readonly hour: number | null;
  readonly min: number | null;
  readonly sec: number;
}

export function buildWibDate(params: BuildWibDateParams): ParsedDateInfo | null {
  const { year, month, day, hour = 9, min = 0, sec = 0, precision = "exact" } = params;
  if (!Number.isInteger(year) || year < 1990 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;

  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(min)}:${pad(sec)}+07:00`;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return null;
  return { date: dt, year, month, precision };
}

function parseTimeOverride(timeVal: unknown): TimeOverride {
  const rawTime = cleanStr(timeVal);
  if (!rawTime) return { hour: null, min: null, sec: 0 };

  const tm = rawTime.match(/(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?/);
  if (!tm) return { hour: null, min: null, sec: 0 };

  return {
    hour: Math.min(23, Math.max(0, Number.parseInt(tm[1], 10))),
    min: Math.min(59, Math.max(0, Number.parseInt(tm[2], 10))),
    sec: tm[3] ? Math.min(59, Math.max(0, Number.parseInt(tm[3], 10))) : 0,
  };
}

function applyTimeOverride(base: BuildWibDateParams, override: TimeOverride): ParsedDateInfo | null {
  return buildWibDate({
    ...base,
    hour: override.hour ?? base.hour ?? 9,
    min: override.min ?? base.min ?? 0,
    sec: override.hour !== null ? override.sec : (base.sec ?? 0),
  });
}

function parseNumericExcelDate(num: number, override: TimeOverride): ParsedDateInfo | null {
  if (!Number.isFinite(num)) return null;
  if (num >= 2000 && num <= 2100 && Number.isInteger(num)) {
    return applyTimeOverride({ year: num, month: 1, day: 1, precision: "year_only" }, override);
  }
  if (num <= 20000 || num >= 90000) return null;

  const utcDays = Math.floor(num - 25569);
  const frac = num - Math.floor(num);
  const totalSecs = Math.round(frac * 86400);
  const d = new Date(utcDays * 86400 * 1000);
  return applyTimeOverride(
    {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: Math.floor(totalSecs / 3600) % 24,
      min: Math.floor((totalSecs % 3600) / 60),
      sec: totalSecs % 60,
      precision: "exact",
    },
    override,
  );
}

function parseStringDate(rawDate: string, override: TimeOverride): ParsedDateInfo | null {
  if (/^\d{5}(?:\.\d+)?$/.test(rawDate)) {
    return parseNumericExcelDate(Number(rawDate), override);
  }

  const isoMatch = rawDate.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?)?/);
  if (isoMatch) {
    return applyTimeOverride(
      {
        year: Number.parseInt(isoMatch[1], 10),
        month: Number.parseInt(isoMatch[2], 10),
        day: Number.parseInt(isoMatch[3], 10),
        hour: isoMatch[4] ? Number.parseInt(isoMatch[4], 10) : 9,
        min: isoMatch[5] ? Number.parseInt(isoMatch[5], 10) : 0,
        sec: isoMatch[6] ? Number.parseInt(isoMatch[6], 10) : 0,
        precision: isoMatch[4] ? "exact" : "date_only",
      },
      override,
    );
  }

  const slashMatch = rawDate.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*(AM|PM)?)?/i,
  );
  if (slashMatch) {
    const p1 = Number.parseInt(slashMatch[1], 10);
    const p2 = Number.parseInt(slashMatch[2], 10);
    let yr = Number.parseInt(slashMatch[3], 10);
    if (yr < 100) yr += 2000;
    const isUs = p2 > 12 && p1 <= 12;

    let hh = slashMatch[4] ? Number.parseInt(slashMatch[4], 10) : 9;
    const ampm = (slashMatch[7] ?? "").toUpperCase();
    if (ampm === "PM" && hh < 12) hh += 12;
    if (ampm === "AM" && hh === 12) hh = 0;

    return applyTimeOverride(
      {
        year: yr,
        month: isUs ? p1 : p2,
        day: isUs ? p2 : p1,
        hour: hh,
        min: slashMatch[5] ? Number.parseInt(slashMatch[5], 10) : 0,
        sec: slashMatch[6] ? Number.parseInt(slashMatch[6], 10) : 0,
        precision: slashMatch[4] ? "exact" : "date_only",
      },
      override,
    );
  }

  const yrOnly = rawDate.match(/^(20\d{2})$/);
  if (yrOnly) {
    return applyTimeOverride({ year: Number.parseInt(yrOnly[1], 10), month: 1, day: 1, precision: "year_only" }, override);
  }

  return null;
}

export function parseFlexibleDate(dateVal: unknown, timeVal?: unknown, yearFallback?: unknown): ParsedDateInfo | null {
  const override = parseTimeOverride(timeVal);

  if (dateVal instanceof Date && !Number.isNaN(dateVal.getTime())) {
    const period = toWibPeriod(dateVal);
    if (!period) return null;
    return { date: dateVal, year: period.year, month: period.month, precision: "exact" };
  }

  if (typeof dateVal === "number") {
    const numeric = parseNumericExcelDate(dateVal, override);
    if (numeric) return numeric;
  }

  const rawDate = cleanStr(dateVal);
  if (rawDate && !EMPTY_PLACEHOLDERS.has(rawDate.toLowerCase())) {
    const parsed = parseStringDate(rawDate, override);
    if (parsed) return parsed;
  }

  const yMatch = cleanStr(yearFallback).match(/(20\d{2})/);
  if (yMatch) {
    return applyTimeOverride({ year: Number.parseInt(yMatch[1], 10), month: 1, day: 1, precision: "year_only" }, override);
  }

  return null;
}
