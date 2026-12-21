"use client";

import type { MonthlyCsiTrendPoint } from "@kawan-lrs/shared";

export interface CsiTrendChartSvgProps {
  readonly points: readonly MonthlyCsiTrendPoint[];
  readonly targetPct: number;
}

export function CsiTrendChartSvg({ points, targetPct }: CsiTrendChartSvgProps) {
  if (points.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 text-center text-xs text-slate-500">
        Belum ada data tren bulanan pada filter proyek/periode yang dipilih.
      </div>
    );
  }

  const width = 560;
  const height = 214;
  const padLeft = 44;
  const padRight = 38;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yForPct = (pct: number) => padTop + plotH * (1 - Math.max(0, Math.min(100, pct)) / 100);
  const xForIdx = (idx: number) =>
    points.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (points.length - 1)) * plotW;

  const coords = points.map((pt, idx) => ({
    ...pt,
    x: xForIdx(idx),
    y: yForPct(pt.csiPct),
  }));

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : "";

  const targetY = yForPct(targetPct);

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label="Grafik Tren CSI Bulanan"
      >
        {/* Grid Horizontal (0, 25, 50, 75, 100) */}
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = yForPct(tick);
          return (
            <g key={tick}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#E2E8F0" strokeWidth="1" />
              <text x={padLeft - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill="#94A3B8">
                {tick}%
              </text>
            </g>
          );
        })}

        {/* Garis Target CSI Korporat */}
        <line
          x1={padLeft}
          y1={targetY}
          x2={width - padRight}
          y2={targetY}
          stroke="#D32F2F"
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />
        <text x={width - padRight} y={targetY - 4} textAnchor="end" fontSize="9" fontWeight="700" fill="#D32F2F">
          Target {targetPct.toFixed(0)}%
        </text>

        {/* Area & Garis Tren */}
        {areaPath && <path d={areaPath} fill="#003B73" fillOpacity="0.08" />}
        {coords.length > 1 && (
          <path d={linePath} fill="none" stroke="#003B73" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {/* Titik Data + Label Bulan */}
        {coords.map((c) => (
          <g key={`${c.year}-${c.month}`}>
            <circle cx={c.x} cy={c.y} r="4.5" fill="#003B73" stroke="#FFFFFF" strokeWidth="2">
              <title>{`${c.label}: CSI ${c.csiPct.toFixed(2)}% (${c.respondentCount} responden)`}</title>
            </circle>
            <text
              x={c.x}
              y={c.y - 9}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="700"
              fill="#003B73"
            >
              {c.csiPct.toFixed(1)}%
            </text>
            <text
              x={c.x}
              y={height - 10}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="600"
              fill="#64748B"
            >
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
