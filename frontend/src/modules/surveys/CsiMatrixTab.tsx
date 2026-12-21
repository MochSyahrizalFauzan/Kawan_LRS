"use client";

import { useEffect, useState } from "react";
import type { CsiMatrixResponse, ProjectListItem } from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import { fetchCsiMatrix } from "@/modules/analytics/api";
import { fetchProjects } from "@/modules/master-data/api";

export function CsiMatrixTab() {
  const { hasPermission } = useAdminAuth();
  const canViewMaster = hasPermission("master.view");

  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [projectId, setProjectId] = useState("all");
  const [data, setData] = useState<CsiMatrixResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
    fetchCsiMatrix({ projectId })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setErrorMsg(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setErrorMsg(error instanceof ApiError ? error.message : "Gagal memuat Matriks CSI.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center">
        <div className="w-full sm:max-w-md">
          <label htmlFor="csi-matrix-project" className="mb-1 block text-[11px] font-bold text-slate-500 uppercase">
            Filter Proyek Matriks CSI
          </label>
          <select
            id="csi-matrix-project"
            name="csiMatrixProject"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <option value="all">Semua Proyek</option>
            <option value="GENERAL">Umum / Non-Kontrak</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.code}] {p.name}
              </option>
            ))}
          </select>
        </div>

        {data && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2">
              <span className="block text-[10px] font-bold text-slate-500 uppercase">CSI Total</span>
              <span className="font-mono text-base font-black text-[var(--c-lrs-blue)] tabular-nums">
                {data.matrix.hasData ? `${data.matrix.csiTotal.toFixed(2)}%` : "—"}
              </span>
              <span className="ml-1.5 text-[11px] font-bold text-slate-600">
                ({data.matrix.predicate.labelId})
              </span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
              <span className="block text-[10px] font-bold text-slate-500 uppercase">Responden</span>
              <span className="font-mono text-base font-black text-slate-900 tabular-nums">
                {data.matrix.respondentCount}
              </span>
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900">
          {errorMsg}
        </div>
      )}

      {/* Ringkasan Kategori A/B/C */}
      {data && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {data.byCategory.map((cat) => (
            <div key={cat.code} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-xs font-extrabold text-[var(--c-lrs-blue)]">
                  Kategori {cat.code}
                </span>
                <span className="font-mono text-sm font-black text-slate-900 tabular-nums">
                  {cat.hasData ? `${cat.csiPct.toFixed(2)}%` : "—"}
                </span>
              </div>
              <p className="mt-1.5 text-xs font-bold text-slate-800">{cat.nameId}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {cat.predicate.labelId} · {cat.ratedCount} indikator terukur
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Tabel Matriks CSI 21 Indikator (Scroll Horizontal Terkendali di Dalam Kontainer) */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold tracking-wider text-slate-600 uppercase">
                <th className="px-3 py-2.5">Kode</th>
                <th className="px-3 py-2.5">Indikator (FRM-QOP-06-02)</th>
                <th className="px-2 py-2.5 text-right">N</th>
                <th className="px-2 py-2.5 text-right">Kps 1-5 (%)</th>
                <th className="px-2 py-2.5 text-right">I</th>
                <th className="px-2 py-2.5 text-right">S</th>
                <th className="px-2 py-2.5 text-right">GAP</th>
                <th className="px-2 py-2.5 text-right">I×S</th>
                <th className="px-2 py-2.5 text-center">&lt;4</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    Menghitung Matriks CSI 21 Indikator...
                  </td>
                </tr>
              ) : (
                (data?.matrix.rows ?? []).map((row) => (
                  <tr key={row.code} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono font-bold text-[var(--c-lrs-blue)]">{row.code}</td>
                    <td className="px-3 py-2 font-medium text-slate-800">{row.textId}</td>
                    <td className="px-2 py-2 text-right font-mono text-slate-600">{row.satCount}</td>
                    <td className="px-2 py-2 text-right font-mono text-[10px] text-slate-500">
                      {row.hasRatings
                        ? `${row.satDist[1].toFixed(0)}/${row.satDist[2].toFixed(0)}/${row.satDist[3].toFixed(0)}/${row.satDist[4].toFixed(0)}/${row.satDist[5].toFixed(0)}`
                        : "—"}
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-semibold text-slate-800">
                      {row.hasRatings ? row.indexI.toFixed(2) : "—"}
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-semibold text-slate-800">
                      {row.hasRatings ? row.indexS.toFixed(2) : "—"}
                    </td>
                    <td
                      className={[
                        "px-2 py-2 text-right font-mono font-bold",
                        row.gap < 0 ? "text-rose-700" : row.gap > 0 ? "text-emerald-700" : "text-slate-500",
                      ].join(" ")}
                    >
                      {row.hasRatings ? row.gap.toFixed(2) : "—"}
                    </td>
                    <td className="px-2 py-2 text-right font-mono font-semibold text-slate-700">
                      {row.hasRatings ? row.impSatisf.toFixed(1) : "—"}
                    </td>
                    <td className="px-2 py-2 text-center font-mono">
                      {row.lowScoreCount > 0 ? (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-bold text-amber-900">
                          {row.lowScoreCount}
                        </span>
                      ) : (
                        <span className="text-slate-300">0</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
