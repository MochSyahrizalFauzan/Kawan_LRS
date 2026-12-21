"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ALL_SURVEY_INDICATORS,
  type ProjectListItem,
  type SurveyDetailResponse,
  type SurveyListItem,
} from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import { fetchProjects } from "@/modules/master-data/api";
import { fetchSurveyDetail, fetchSurveys, updateSurveyMetadata } from "./api";

const INDICATOR_TEXT_MAP = new Map<string, string>(
  ALL_SURVEY_INDICATORS.map((ind) => [ind.code, ind.textId]),
);

const SOURCE_LABELS: Record<SurveyListItem["source"], string> = {
  PUBLIC_GENERAL: "Portal Umum",
  PUBLIC_QR: "QR Proyek",
  EXCEL_IMPORT: "Import Excel",
};

const YEAR_OPTIONS = ["", "2024", "2025", "2026", "2027"] as const;

export function SurveyListTab() {
  const { hasPermission } = useAdminAuth();
  const canEditMeta = hasPermission("survey.metadata.update");
  const canViewMaster = hasPermission("master.view");

  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [items, setItems] = useState<SurveyListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [lowScoreTotal, setLowScoreTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState("");
  const [projectId, setProjectId] = useState("all");
  const [category, setCategory] = useState("all");
  const [onlyLowScore, setOnlyLowScore] = useState(false);
  const [fromYear, setFromYear] = useState("");
  const [toYear, setToYear] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Dialog Rincian 21 Indikator
  const detailDialogRef = useRef<HTMLDialogElement>(null);
  const [detailData, setDetailData] = useState<SurveyDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Dialog Edit Metadata
  const editDialogRef = useRef<HTMLDialogElement>(null);
  const [editTarget, setEditTarget] = useState<SurveyDetailResponse | null>(null);
  const [editClientName, setEditClientName] = useState("");
  const [editInstitution, setEditInstitution] = useState("");
  const [editSection, setEditSection] = useState("");
  const [editRole, setEditRole] = useState("");
  const [editProjectId, setEditProjectId] = useState("");
  const [editPersonnel, setEditPersonnel] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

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
    fetchSurveys({
      search: search.trim() || undefined,
      projectId,
      category,
      onlyLowScore,
      fromYear: fromYear || undefined,
      toYear: toYear || undefined,
      page,
      pageSize: 15,
    })
      .then((res) => {
        if (cancelled) return;
        setItems([...res.items]);
        setTotal(res.total);
        setLowScoreTotal(res.lowScoreTotal);
        setTotalPages(res.totalPages);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFeedback({
          type: "error",
          text: error instanceof ApiError ? error.message : "Gagal memuat daftar data survei.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, projectId, category, onlyLowScore, fromYear, toYear, page, reloadTick]);

  async function openDetailDialog(id: string) {
    setLoadingDetail(true);
    setDetailData(null);
    detailDialogRef.current?.showModal();
    try {
      const detail = await fetchSurveyDetail(id);
      setDetailData(detail);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal memuat rincian 21 indikator survei.",
      });
      detailDialogRef.current?.close();
    } finally {
      setLoadingDetail(false);
    }
  }

  async function openEditDialog(id: string) {
    setFeedback(null);
    try {
      const detail = await fetchSurveyDetail(id);
      setEditTarget(detail);
      setEditClientName(detail.clientName);
      setEditInstitution(detail.clientInstitution ?? "");
      setEditSection(detail.clientSection ?? "");
      setEditRole(detail.clientRole ?? "");
      setEditProjectId(detail.projectId ?? "");
      setEditPersonnel(detail.accompanyingPersonnelName ?? "");
      setEditNotes(detail.generalNotes ?? "");
      editDialogRef.current?.showModal();
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal memuat metadata survei.",
      });
    }
  }

  async function handleEditSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      await updateSurveyMetadata(editTarget.id, {
        clientName: editClientName.trim(),
        clientInstitution: editInstitution.trim() || null,
        clientSection: editSection.trim() || null,
        clientRole: editRole.trim() || null,
        projectId: editProjectId || null,
        accompanyingPersonnelName: editPersonnel.trim() || null,
        generalNotes: editNotes.trim() || null,
      });
      editDialogRef.current?.close();
      setFeedback({
        type: "success",
        text: `Metadata survei ${editTarget.referenceNo} berhasil diperbarui dan tercatat di Audit Trail.`,
      });
      setReloadTick((n) => n + 1);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal memperbarui metadata survei.",
      });
    } finally {
      setSavingEdit(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Lencana Audit Hard-Lock */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50/60 px-4 py-3 text-xs text-slate-700">
        <div>
          <strong className="text-[var(--c-lrs-blue)]">🔒 Audit Hard-Lock Aktif (ISO 9001/37001):</strong>{" "}
          Data responden survei &amp; skor penilaian 21 indikator tidak dapat dihapus melalui aplikasi.
        </div>
        <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-900 tabular-nums">
          Sorotan Skor &lt; 4: {lowScoreTotal} responden
        </span>
      </div>

      {feedback && (
        <div
          role="status"
          className={[
            "rounded-xl border px-4 py-3 text-sm font-medium",
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900",
          ].join(" ")}
        >
          {feedback.text}
        </div>
      )}

      {/* Filter Toolbar + Toggle Cepat Hanya Skor < 4 */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="md:col-span-4">
            <label htmlFor="survey-filter-search" className="sr-only">
              Cari referensi, nama responden, instansi, atau proyek
            </label>
            <input
              id="survey-filter-search"
              name="surveySearch"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari no. referensi, responden, instansi, proyek..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="survey-filter-project" className="sr-only">
              Filter Proyek
            </label>
            <select
              id="survey-filter-project"
              name="surveyProject"
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setPage(1);
              }}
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

          <div className="md:col-span-2">
            <label htmlFor="survey-filter-cat" className="sr-only">
              Filter Kategori
            </label>
            <select
              id="survey-filter-cat"
              name="surveyCategory"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <option value="all">Semua Kategori</option>
              <option value="A">Kategori A</option>
              <option value="B">Kategori B</option>
              <option value="C">Kategori C</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2 md:col-span-3">
            <select
              id="survey-from-year"
              name="surveyFromYear"
              aria-label="Tahun Awal"
              value={fromYear}
              onChange={(e) => {
                setFromYear(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-semibold text-slate-800"
            >
              {YEAR_OPTIONS.map((y) => (
                <option key={`fy-${y || "all"}`} value={y}>
                  {y ? `Dari ${y}` : "Thn Awal"}
                </option>
              ))}
            </select>
            <select
              id="survey-to-year"
              name="surveyToYear"
              aria-label="Tahun Akhir"
              value={toYear}
              onChange={(e) => {
                setToYear(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-semibold text-slate-800"
            >
              {YEAR_OPTIONS.map((y) => (
                <option key={`ty-${y || "all"}`} value={y}>
                  {y ? `s.d. ${y}` : "Thn Akhir"}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs font-bold text-amber-950">
            <input
              id="survey-only-low-score"
              name="onlyLowScore"
              type="checkbox"
              checked={onlyLowScore}
              onChange={(e) => {
                setOnlyLowScore(e.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 rounded border-amber-400 text-amber-600"
            />
            <span>Hanya Skor &lt; 4 (Sorotan Alasan Wajib)</span>
          </label>

          <button
            type="button"
            onClick={() => {
              setSearch("");
              setProjectId("all");
              setCategory("all");
              setOnlyLowScore(false);
              setFromYear("");
              setToYear("");
              setPage(1);
            }}
            className="text-xs font-bold text-slate-500 hover:text-[var(--c-lrs-blue)]"
          >
            Reset Filter
          </button>
        </div>
      </div>

      {/* Tabel Desktop & Kartu Mobile */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-bold tracking-wider text-slate-600 uppercase">
                <th className="px-4 py-3">Referensi &amp; Waktu WIB</th>
                <th className="px-4 py-3">Responden &amp; Proyek</th>
                <th className="px-4 py-3 text-center">Kat / Sumber</th>
                <th className="px-4 py-3 text-right">Rata-Rata I / S</th>
                <th className="px-4 py-3">Sorotan Skor &lt; 4</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                    Memuat data survei...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                    Belum ada data responden survei yang sesuai filter.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.id}
                    className={item.hasLowScore ? "bg-amber-50/30 hover:bg-amber-50/60" : "hover:bg-slate-50/70"}
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="font-mono text-xs font-bold text-[var(--c-lrs-blue)]">
                        {item.referenceNo}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">{item.submittedAtWib}</div>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-slate-900">{item.clientName}</div>
                      <div className="text-xs text-slate-500">{item.projectName}</div>
                      {item.clientInstitution && (
                        <div className="text-[11px] text-slate-400">{item.clientInstitution}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center align-top">
                      <span className="inline-block rounded-md bg-blue-50 px-2 py-0.5 font-mono text-xs font-extrabold text-[var(--c-lrs-blue)]">
                        Kat {item.category}
                      </span>
                      <div className="mt-1 text-[11px] text-slate-500">{SOURCE_LABELS[item.source]}</div>
                    </td>
                    <td className="px-4 py-3 text-right align-top font-mono text-xs font-bold text-slate-800 tabular-nums">
                      {item.avgImportance.toFixed(2)} / {item.avgSatisfaction.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 align-top text-xs">
                      {item.hasLowScore ? (
                        <div className="space-y-1">
                          <span className="inline-flex rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                            ⚠ {item.lowScoreCount} indikator &lt; 4
                          </span>
                          {item.lowScoreItems.slice(0, 2).map((ls) => (
                            <p key={ls.indicatorCode} className="line-clamp-1 text-[11px] text-slate-700">
                              <strong className="font-mono text-rose-700">
                                {ls.indicatorCode} ({ls.satisfactionScore}):
                              </strong>{" "}
                              {ls.lowScoreReason ?? "—"}
                            </p>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700">✓ Semua ≥ 4</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right align-top">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openDetailDialog(item.id)}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-[var(--c-lrs-blue)] hover:bg-blue-100"
                        >
                          Rincian
                        </button>
                        {canEditMeta && (
                          <button
                            type="button"
                            onClick={() => void openEditDialog(item.id)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Edit Metadata
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Kartu Mobile */}
        <div className="divide-y divide-slate-100 lg:hidden">
          {loading ? (
            <p className="p-4 text-center text-sm text-slate-500">Memuat data survei...</p>
          ) : items.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">Belum ada data survei yang cocok.</p>
          ) : (
            items.map((item) => (
              <div key={item.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-[var(--c-lrs-blue)]">{item.referenceNo}</p>
                    <p className="text-sm font-bold text-slate-900">{item.clientName}</p>
                    <p className="text-xs text-slate-500">{item.projectName}</p>
                  </div>
                  <span className="shrink-0 rounded-md bg-blue-50 px-2 py-0.5 font-mono text-xs font-bold text-[var(--c-lrs-blue)]">
                    Kat {item.category}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                  <span>I/S: {item.avgImportance.toFixed(1)}/{item.avgSatisfaction.toFixed(1)}</span>
                  {item.hasLowScore && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      ⚠ {item.lowScoreCount} skor &lt; 4
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => void openDetailDialog(item.id)}
                    className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[var(--c-lrs-blue)]"
                  >
                    Rincian
                  </button>
                  {canEditMeta && (
                    <button
                      type="button"
                      onClick={() => void openEditDialog(item.id)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      Edit Metadata
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Paginasi */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
          <span className="tabular-nums">Total {total} respons survei</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold disabled:opacity-50"
            >
              Sebelumnya
            </button>
            <span className="font-mono tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold disabled:opacity-50"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Native <dialog> Rincian 21 Indikator */}
      <dialog
        ref={detailDialogRef}
        aria-labelledby="survey-detail-title"
        className="m-auto w-[min(95vw,46rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
      >
        <div className="flex max-h-[88vh] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-4">
            <div>
              <h3 id="survey-detail-title" className="text-base font-extrabold text-slate-900">
                Rincian Respons Survei {detailData?.referenceNo ?? ""}
              </h3>
              {detailData && (
                <p className="mt-0.5 text-xs text-slate-500">
                  {detailData.clientName} · {detailData.projectName} · {detailData.submittedAtWib}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => detailDialogRef.current?.close()}
              aria-label="Tutup rincian"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200"
            >
              ✕
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
            {loadingDetail || !detailData ? (
              <p className="py-8 text-center text-slate-500">Memuat rincian indikator...</p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
                  <div>
                    <span className="text-slate-500">Instansi:</span>{" "}
                    <strong>{detailData.clientInstitution ?? "—"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Jabatan / Bagian:</span>{" "}
                    <strong>{[detailData.clientRole, detailData.clientSection].filter(Boolean).join(" / ") || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Personel Pendamping:</span>{" "}
                    <strong>{detailData.accompanyingPersonnelName ?? "—"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">QR / Batch:</span>{" "}
                    <strong className="font-mono">
                      {detailData.qrCodeLabel ?? detailData.importBatchCode ?? "Organik Umum"}
                    </strong>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="font-extrabold tracking-wider text-slate-600 uppercase">
                    Jawaban Indikator ({detailData.answers.length} item)
                  </h4>
                  {detailData.answers.map((ans) => {
                    const isLow = ans.satisfactionScore < 4;
                    return (
                      <div
                        key={ans.indicatorCode}
                        className={[
                          "rounded-xl border p-3",
                          isLow ? "border-amber-300 bg-amber-50/50" : "border-slate-200 bg-white",
                        ].join(" ")}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-semibold text-slate-900">
                            <span className="mr-1.5 rounded bg-[var(--c-lrs-blue)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                              {ans.indicatorCode}
                            </span>
                            {INDICATOR_TEXT_MAP.get(ans.indicatorCode) ?? ans.indicatorCode}
                          </p>
                          <div className="shrink-0 font-mono font-bold tabular-nums">
                            I:{ans.importanceScore} ·{" "}
                            <span className={isLow ? "text-rose-700" : "text-emerald-700"}>
                              S:{ans.satisfactionScore}
                            </span>
                          </div>
                        </div>
                        {isLow && (
                          <p className="mt-1.5 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-[11px] text-amber-950">
                            <strong>Alasan Skor &lt; 4:</strong> {ans.lowScoreReason ?? "—"}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {detailData.generalNotes && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="block font-bold text-slate-600">Saran &amp; Catatan Umum</span>
                    <p className="mt-1 text-slate-800">{detailData.generalNotes}</p>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex justify-end border-t border-slate-100 bg-slate-50/70 px-5 py-3">
            <button
              type="button"
              onClick={() => detailDialogRef.current?.close()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-xs font-bold text-slate-700"
            >
              Tutup
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog> Edit Metadata Responden */}
      <dialog
        ref={editDialogRef}
        aria-labelledby="survey-edit-title"
        className="m-auto w-[min(94vw,34rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
      >
        <form onSubmit={handleEditSubmit} className="flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-5 py-4">
            <h3 id="survey-edit-title" className="text-base font-bold text-slate-900">
              Edit Metadata Survei {editTarget?.referenceNo ?? ""}
            </h3>
            <button
              type="button"
              onClick={() => editDialogRef.current?.close()}
              aria-label="Tutup edit metadata"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-200"
            >
              ✕
            </button>
          </div>

          <div className="space-y-3 p-5 text-sm">
            <p className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] text-slate-700">
              Hanya metadata responden &amp; proyek yang dapat diperbarui. Skor penilaian 21 indikator terkunci
              permanen dan perubahan ini akan dicatat pada Audit Trail.
            </p>

            <div>
              <label htmlFor="edit-meta-name" className="mb-1 block text-xs font-bold text-slate-700">
                Nama Responden <span className="text-rose-500">*</span>
              </label>
              <input
                id="edit-meta-name"
                name="clientName"
                type="text"
                required
                value={editClientName}
                onChange={(e) => setEditClientName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="edit-meta-inst" className="mb-1 block text-xs font-bold text-slate-700">
                Instansi / Perusahaan
              </label>
              <input
                id="edit-meta-inst"
                name="clientInstitution"
                type="text"
                value={editInstitution}
                onChange={(e) => setEditInstitution(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-meta-section" className="mb-1 block text-xs font-bold text-slate-700">
                  Bagian / Divisi
                </label>
                <input
                  id="edit-meta-section"
                  name="clientSection"
                  type="text"
                  value={editSection}
                  onChange={(e) => setEditSection(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="edit-meta-role" className="mb-1 block text-xs font-bold text-slate-700">
                  Jabatan
                </label>
                <input
                  id="edit-meta-role"
                  name="clientRole"
                  type="text"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="edit-meta-project" className="mb-1 block text-xs font-bold text-slate-700">
                Proyek Terkait
              </label>
              <select
                id="edit-meta-project"
                name="projectId"
                value={editProjectId}
                onChange={(e) => setEditProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="">Umum / Non-Kontrak</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.code}] {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="edit-meta-pic" className="mb-1 block text-xs font-bold text-slate-700">
                Personel Pendamping
              </label>
              <input
                id="edit-meta-pic"
                name="accompanyingPersonnelName"
                type="text"
                value={editPersonnel}
                onChange={(e) => setEditPersonnel(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="edit-meta-notes" className="mb-1 block text-xs font-bold text-slate-700">
                Saran / Catatan Umum
              </label>
              <textarea
                id="edit-meta-notes"
                name="generalNotes"
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
            <button
              type="button"
              onClick={() => editDialogRef.current?.close()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="kawan-btn-primary rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {savingEdit ? "Menyimpan..." : "Simpan Metadata"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
