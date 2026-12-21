"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  COMPANY_NAME,
  type AnalyticsExportFormat,
  type ExecutiveDashboardResponse,
  type ProjectListItem,
} from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import { fetchProjects } from "@/modules/master-data/api";
import { downloadAnalyticsReport, fetchExecutiveDashboard } from "./api";
import { CsiGaugeSvg } from "./CsiGaugeSvg";
import { CsiTrendChartSvg } from "./CsiTrendChartSvg";

const MONTH_OPTIONS = [
  { value: "", label: "Semua Bulan" },
  { value: "1", label: "Januari" },
  { value: "2", label: "Februari" },
  { value: "3", label: "Maret" },
  { value: "4", label: "April" },
  { value: "5", label: "Mei" },
  { value: "6", label: "Juni" },
  { value: "7", label: "Juli" },
  { value: "8", label: "Agustus" },
  { value: "9", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Desember" },
] as const;

const YEAR_OPTIONS = ["", "2024", "2025", "2026", "2027"] as const;

export function ExecutiveDashboardWorkspace() {
  const { hasPermission } = useAdminAuth();
  const canExport = hasPermission("dashboard.export");
  const canViewMaster = hasPermission("master.view");
  const canViewSurveys = hasPermission("survey.view");

  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [projectId, setProjectId] = useState("all");
  const [fromMonth, setFromMonth] = useState("");
  const [fromYear, setFromYear] = useState("");
  const [toMonth, setToMonth] = useState("");
  const [toYear, setToYear] = useState("");

  const [data, setData] = useState<ExecutiveDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingFormat, setExportingFormat] = useState<AnalyticsExportFormat | null>(null);
  const [feedback, setFeedback] = useState<{ type: "error" | "info" | "success"; text: string } | null>(null);

  useEffect(() => {
    if (!canViewMaster) return;
    let cancelled = false;
    fetchProjects({ page: 1, pageSize: 200 })
      .then((res) => {
        if (!cancelled) setProjects([...res.items]);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [canViewMaster]);

  useEffect(() => {
    let cancelled = false;
    fetchExecutiveDashboard({
      projectId,
      fromYear: fromYear || undefined,
      fromMonth: fromMonth || undefined,
      toYear: toYear || undefined,
      toMonth: toMonth || undefined,
    })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setFeedback(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFeedback({
          type: "error",
          text: error instanceof ApiError ? error.message : "Gagal memuat data Dashboard Eksekutif.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, fromYear, fromMonth, toYear, toMonth]);

  function handleResetFilters() {
    setProjectId("all");
    setFromMonth("");
    setFromYear("");
    setToMonth("");
    setToYear("");
    setFeedback(null);
  }

  async function handleExport(format: AnalyticsExportFormat) {
    setExportingFormat(format);
    setFeedback(null);
    try {
      await downloadAnalyticsReport(
        {
          projectId,
          fromYear: fromYear || undefined,
          fromMonth: fromMonth || undefined,
          toYear: toYear || undefined,
          toMonth: toMonth || undefined,
        },
        format,
        "summary",
      );
      setFeedback({
        type: "success",
        text: `Laporan evaluasi format ${format.toUpperCase()} berhasil diunduh.`,
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === "EMPTY_EXPORT_DATA") {
        setFeedback({
          type: "info",
          text: error.message,
        });
      } else {
        setFeedback({
          type: "error",
          text: error instanceof ApiError ? error.message : `Gagal mengunduh laporan ${format.toUpperCase()}.`,
        });
      }
    } finally {
      setExportingFormat(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header + Tombol Ekspor Laporan (.xlsx / .csv / .pdf) */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <p className="text-xs font-bold tracking-wider text-[var(--c-lrs-blue)] uppercase">
              MOD-02 • Dashboard Eksekutif CSI ({COMPANY_NAME})
            </p>
            <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              Ringkasan Kepuasan &amp; Layanan
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
              Pantauan indeks kepuasan pelanggan (FRM-QOP-06-02), tren bulanan WIB, progres proyek, dan ringkasan
              keluhan SLA 48 jam.
            </p>
          </div>

          {canExport && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={exportingFormat !== null}
                onClick={() => void handleExport("xlsx")}
                className="kawan-btn-primary rounded-xl px-3.5 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {exportingFormat === "xlsx" ? "Menyiapkan..." : "Unduh Excel (.xlsx)"}
              </button>
              <button
                type="button"
                disabled={exportingFormat !== null}
                onClick={() => void handleExport("csv")}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {exportingFormat === "csv" ? "Menyiapkan..." : "Unduh CSV"}
              </button>
              <button
                type="button"
                disabled={exportingFormat !== null}
                onClick={() => void handleExport("pdf")}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
              >
                {exportingFormat === "pdf" ? "Menyiapkan..." : "Unduh PDF"}
              </button>
            </div>
          )}
        </div>

        {/* Bar Filter Proyek & Rentang Bulan–Tahun WIB (Lintas Tahun) */}
        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="dash-filter-project" className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">
              Proyek
            </label>
            <select
              id="dash-filter-project"
              name="projectId"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            >
              <option value="all">Semua Proyek</option>
              <option value="GENERAL">Survei Umum (Non-Kontrak)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.code}] {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="dash-from-month" className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">
              Dari Bulan
            </label>
            <select
              id="dash-from-month"
              name="fromMonth"
              value={fromMonth}
              onChange={(e) => setFromMonth(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.label} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-1">
            <label htmlFor="dash-from-year" className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">
              Thn Awal
            </label>
            <select
              id="dash-from-year"
              name="fromYear"
              value={fromYear}
              onChange={(e) => setFromYear(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-semibold text-slate-800"
            >
              {YEAR_OPTIONS.map((y) => (
                <option key={y || "all"} value={y}>
                  {y || "Semua"}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="dash-to-month" className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">
              Sampai Bulan
            </label>
            <select
              id="dash-to-month"
              name="toMonth"
              value={toMonth}
              onChange={(e) => setToMonth(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800"
            >
              {MONTH_OPTIONS.map((m) => (
                <option key={m.label} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-1">
            <label htmlFor="dash-to-year" className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">
              Thn Akhir
            </label>
            <select
              id="dash-to-year"
              name="toYear"
              value={toYear}
              onChange={(e) => setToYear(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-semibold text-slate-800"
            >
              {YEAR_OPTIONS.map((y) => (
                <option key={y || "all"} value={y}>
                  {y || "Semua"}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end lg:col-span-2">
            <button
              type="button"
              onClick={handleResetFilters}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              Reset Filter
            </button>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className={[
            "rounded-xl border px-4 py-3 text-sm font-medium",
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : feedback.type === "info"
                ? "border-amber-200 bg-amber-50 text-amber-950"
                : "border-emerald-200 bg-emerald-50 text-emerald-900",
          ].join(" ")}
        >
          {feedback.text}
        </div>
      )}

      {/* 4 Kartu KPI Eksekutif */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="block text-[11px] font-bold text-slate-500 uppercase">Total Responden</span>
          <span className="mt-1 block font-mono text-2xl font-black text-[var(--c-lrs-blue)] tabular-nums">
            {loading ? "…" : (data?.kpi.totalRespondents ?? 0)}
          </span>
          <span className="text-[11px] text-amber-700">
            Skor &lt; 4: {data?.kpi.lowScoreResponseCount ?? 0} responden
          </span>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-2xs">
          <span className="block text-[11px] font-bold text-[var(--c-lrs-blue)] uppercase">CSI Total (%)</span>
          <span className="mt-1 block font-mono text-2xl font-black text-[var(--c-lrs-blue)] tabular-nums">
            {loading ? "…" : data?.matrix.hasData ? `${data.kpi.csiTotalPct.toFixed(2)}%` : "—"}
          </span>
          <span className="text-[11px] font-semibold text-slate-600">
            {data?.kpi.predicate.labelId ?? "Belum Ada Data"} (Target {data?.targetCsiPct ?? 80}%)
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="block text-[11px] font-bold text-slate-500 uppercase">Keluhan &amp; SLA 48j</span>
          <span className="mt-1 block font-mono text-2xl font-black text-slate-900 tabular-nums">
            {loading ? "…" : (data?.kpi.complaints.total ?? 0)}
          </span>
          <span className="text-[11px] text-slate-500">
            Open: {data?.kpi.complaints.open ?? 0} · Lewat SLA:{" "}
            <strong className={(data?.kpi.complaints.slaBreached ?? 0) > 0 ? "text-rose-700" : ""}>
              {data?.kpi.complaints.slaBreached ?? 0}
            </strong>
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="block text-[11px] font-bold text-slate-500 uppercase">Proyek Dinilai</span>
          <span className="mt-1 block font-mono text-2xl font-black text-emerald-700 tabular-nums">
            {loading ? "…" : (data?.kpi.ratedProjectCount ?? 0)}
          </span>
          <span className="text-[11px] text-slate-500">
            Rata-rata I/S: {data?.kpi.avgI.toFixed(1) ?? "0"} / {data?.kpi.avgS.toFixed(1) ?? "0"}
          </span>
        </div>
      </section>

      {/* Gauge CSI + Perbandingan Kategori A/B/C & Grafik Tren Bulanan */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Gauge CSI Korporat</h2>
            <p className="text-xs text-slate-500">Perbandingan skor aktual terhadap target mutu PT Len Railway Systems.</p>
          </div>

          <CsiGaugeSvg
            csiPct={data?.kpi.csiTotalPct ?? 0}
            targetPct={data?.targetCsiPct ?? 80}
            predicate={
              data?.kpi.predicate ?? {
                code: "NO_DATA",
                labelId: "Belum Ada Data",
                labelEn: "No Data",
              }
            }
            hasData={Boolean(data?.matrix.hasData)}
          />

          {/* Perbandingan Kategori A / B / C */}
          <div className="space-y-2.5 border-t border-slate-100 pt-4">
            <h3 className="text-xs font-extrabold tracking-wider text-slate-500 uppercase">
              CSI per Kategori (A / B / C)
            </h3>
            {(data?.byCategory ?? []).map((cat) => (
              <div key={cat.code} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">
                    Kategori {cat.code} — {cat.nameId}
                  </span>
                  <span className="font-mono font-extrabold text-[var(--c-lrs-blue)] tabular-nums">
                    {cat.hasData ? `${cat.csiPct.toFixed(2)}%` : "—"}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[var(--c-lrs-blue)] transition-all"
                    style={{ width: `${cat.hasData ? Math.min(100, cat.csiPct) : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Tren CSI Bulanan (WIB)</h2>
              <p className="text-xs text-slate-500">
                Pergerakan indeks kepuasan per bulan mengikuti filter proyek dan rentang periode aktif.
              </p>
            </div>
            {canViewSurveys && (
              <Link
                href="/admin/surveys"
                className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-[var(--c-lrs-blue)] hover:bg-blue-100"
              >
                Lihat Matriks 21 Indikator →
              </Link>
            )}
          </div>

          <CsiTrendChartSvg points={data?.monthlyTrend ?? []} targetPct={data?.targetCsiPct ?? 80} />
        </section>
      </div>

      {/* Progres Pengisian Survei per Proyek */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-extrabold text-slate-900">Progres Pengisian Survei per Proyek</h2>
          <p className="text-xs text-slate-500">
            Realisasi responden terhadap target kontrak masing-masing proyek PT Len Railway Systems.
          </p>
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-bold tracking-wider text-slate-600 uppercase">
                <th className="px-4 py-3">Kode</th>
                <th className="px-4 py-3">Proyek &amp; Klien</th>
                <th className="px-4 py-3">Progres Target</th>
                <th className="px-4 py-3 text-right">CSI Proyek</th>
                <th className="px-4 py-3 text-center">Skor &lt; 4</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.projectProgress ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-xs text-slate-500">
                    Tidak ada proyek terdaftar untuk filter ini.
                  </td>
                </tr>
              ) : (
                (data?.projectProgress ?? []).map((p) => (
                  <tr key={p.projectId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-[var(--c-lrs-blue)]">{p.code}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">{p.clientName}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                        <span>
                          {p.respondentCount} / {p.targetRespondentCount}
                        </span>
                        <span className="text-[var(--c-lrs-blue)]">{p.progressPct}%</span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[var(--c-lrs-blue)]"
                          style={{ width: `${p.progressPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-extrabold text-slate-800 tabular-nums">
                      {p.csiTotal !== null ? `${p.csiTotal.toFixed(2)}%` : "—"}
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-xs tabular-nums">
                      {p.lowScoreResponseCount > 0 ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-800">
                          {p.lowScoreResponseCount}
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Kartu Mobile Progres Proyek */}
        <div className="divide-y divide-slate-100 md:hidden">
          {(data?.projectProgress ?? []).map((p) => (
            <div key={p.projectId} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold text-[var(--c-lrs-blue)]">{p.code}</p>
                  <p className="text-sm font-bold text-slate-900">{p.name}</p>
                </div>
                <span className="shrink-0 font-mono text-xs font-extrabold text-slate-800 tabular-nums">
                  {p.csiTotal !== null ? `${p.csiTotal.toFixed(1)}%` : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 tabular-nums">
                <span>
                  Responden: {p.respondentCount}/{p.targetRespondentCount} ({p.progressPct}%)
                </span>
                <span>Skor &lt; 4: {p.lowScoreResponseCount}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-[var(--c-lrs-blue)]" style={{ width: `${p.progressPct}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
