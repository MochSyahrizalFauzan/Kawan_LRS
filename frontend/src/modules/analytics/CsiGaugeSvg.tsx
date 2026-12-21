"use client";

import type { CsiQualityPredicateDto } from "@kawan-lrs/shared";

export interface CsiGaugeSvgProps {
  readonly csiPct: number;
  readonly targetPct: number;
  readonly predicate: CsiQualityPredicateDto;
  readonly hasData: boolean;
}

function getArcColor(pct: number, hasData: boolean): string {
  if (!hasData) return "#CBD5E1";
  if (pct >= 81.25) return "#059669"; // Sangat Puas
  if (pct >= 62.5) return "#003B73"; // Puas (LRS Navy)
  if (pct >= 43.75) return "#D97706"; // Cukup
  return "#D32F2F"; // Kurang
}

function getBadgeClass(code: CsiQualityPredicateDto["code"]): string {
  switch (code) {
    case "SANGAT_PUAS":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "PUAS":
      return "border-blue-200 bg-blue-50 text-[var(--c-lrs-blue)]";
    case "CUKUP":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "KURANG":
      return "border-rose-200 bg-rose-50 text-rose-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-600";
  }
}

export function CsiGaugeSvg({ csiPct, targetPct, predicate, hasData }: CsiGaugeSvgProps) {
  const clampedPct = hasData ? Math.max(0, Math.min(100, csiPct)) : 0;
  const clampedTarget = Math.max(0, Math.min(100, targetPct));

  const radius = 104;
  const cx = 140;
  const cy = 128;
  const circumferenceHalf = Math.PI * radius;
  const strokeDashoffset = circumferenceHalf * (1 - clampedPct / 100);
  const arcColor = getArcColor(clampedPct, hasData);

  // Koordinat titik penanda target CSI pada busur 180 derajat (kiri 180° -> kanan 0°)
  const targetAngleRad = Math.PI * (1 - clampedTarget / 100);
  const txOuter = cx + (radius + 12) * Math.cos(targetAngleRad);
  const tyOuter = cy - (radius + 12) * Math.sin(targetAngleRad);
  const txInner = cx + (radius - 12) * Math.cos(targetAngleRad);
  const tyInner = cy - (radius - 12) * Math.sin(targetAngleRad);

  const delta = hasData ? Number((clampedPct - clampedTarget).toFixed(2)) : null;

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-full max-w-[280px]">
        <svg
          viewBox="0 0 280 150"
          className="h-auto w-full"
          role="img"
          aria-label={`Gauge CSI Total ${hasData ? `${clampedPct.toFixed(2)}% (${predicate.labelId})` : "Belum ada data"}`}
        >
          {/* Track Latar */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="22"
            strokeLinecap="round"
          />

          {/* Busur Nilai CSI */}
          {hasData && clampedPct > 0 && (
            <path
              d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
              fill="none"
              stroke={arcColor}
              strokeWidth="22"
              strokeLinecap="round"
              strokeDasharray={circumferenceHalf}
              strokeDashoffset={strokeDashoffset}
            />
          )}

          {/* Garis Penanda Target CSI Korporat */}
          <line
            x1={txInner}
            y1={tyInner}
            x2={txOuter}
            y2={tyOuter}
            stroke="#0F172A"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Label Skala 0% & 100% */}
          <text x="26" y="146" fontSize="10" fontWeight="700" fill="#94A3B8">
            0%
          </text>
          <text x="234" y="146" fontSize="10" fontWeight="700" fill="#94A3B8">
            100%
          </text>
        </svg>

        {/* Nilai Tengah Gauge */}
        <div className="pointer-events-none absolute right-0 bottom-3 left-0 text-center">
          <p className="font-mono text-3xl font-black tracking-tight text-slate-900 tabular-nums">
            {hasData ? `${clampedPct.toFixed(2)}%` : "—"}
          </p>
          <p className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
            Skor CSI Total
          </p>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        <span
          className={`inline-flex rounded-full border px-3 py-0.5 text-xs font-extrabold ${getBadgeClass(predicate.code)}`}
        >
          {predicate.labelId}
        </span>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-600 tabular-nums">
          Target {clampedTarget.toFixed(1)}%
          {delta !== null && (
            <span className={delta >= 0 ? " text-emerald-700" : " text-rose-700"}>
              {" "}
              ({delta >= 0 ? "+" : ""}
              {delta}%)
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
