"use client";

import { useEffect, useState } from "react";
import type { ProjectProgressResponse } from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { fetchProjectProgress } from "./api";

export function ProjectProgressTab() {
  const [data, setData] = useState<ProjectProgressResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchProjectProgress()
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setErrorMsg(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setErrorMsg(error instanceof ApiError ? error.message : "Gagal memuat progres survei proyek.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900">
          {errorMsg}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Proyek Terpantau</span>
            <p className="mt-1 font-mono text-2xl font-black text-[var(--c-lrs-blue)] tabular-nums">
              {data.totalProjects}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Total Realisasi</span>
            <p className="mt-1 font-mono text-2xl font-black text-emerald-700 tabular-nums">
              {data.totalActualRespondents}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <span className="text-[11px] font-bold text-slate-500 uppercase">Total Target Responden</span>
            <p className="mt-1 font-mono text-2xl font-black text-slate-800 tabular-nums">
              {data.totalTargetRespondents}
            </p>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="divide-y divide-slate-100">
          {loading ? (
            <p className="p-6 text-center text-sm text-slate-500">Memuat progres survei proyek...</p>
          ) : (data?.items ?? []).length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">Belum ada proyek aktif yang terdaftar.</p>
          ) : (
            (data?.items ?? []).map((p) => (
              <div key={p.projectId} className="space-y-2 p-4 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:space-y-0">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--c-lrs-blue)]">{p.code}</span>
                    <span
                      className={[
                        "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                        p.status === "ACTIVE"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-blue-200 bg-blue-50 text-[var(--c-lrs-blue)]",
                      ].join(" ")}
                    >
                      {p.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm font-bold text-slate-900">{p.name}</p>
                  <p className="text-xs text-slate-500">{p.clientName}</p>
                </div>

                <div className="w-full shrink-0 sm:w-64">
                  <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                    <span className="text-slate-700">
                      {p.respondentCount} / {p.targetRespondentCount} ({p.progressPct}%)
                    </span>
                    <span className="font-mono text-[var(--c-lrs-blue)]">
                      CSI: {p.csiTotal !== null ? `${p.csiTotal.toFixed(1)}%` : "—"}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-[var(--c-lrs-blue)] transition-all"
                      style={{ width: `${p.progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
