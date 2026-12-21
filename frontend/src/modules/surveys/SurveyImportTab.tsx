"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type {
  ImportBatchMode,
  SurveyImportBatchItem,
  SurveyImportPreviewResponse,
} from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import {
  commitSurveyImport,
  downloadSurveyImportTemplate,
  fetchSurveyImportBatches,
  previewSurveyImport,
  rollbackSurveyImportBatch,
} from "./api";

export function SurveyImportTab() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const rollbackDialogRef = useRef<HTMLDialogElement>(null);

  const [mode, setMode] = useState<ImportBatchMode>("APPEND");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<SurveyImportPreviewResponse | null>(null);
  const [batches, setBatches] = useState<SurveyImportBatchItem[]>([]);
  const [reloadTick, setReloadTick] = useState(0);

  const [loadingBatches, setLoadingBatches] = useState(true);
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Dialog Rollback 1-Klik
  const [rollbackTarget, setRollbackTarget] = useState<SurveyImportBatchItem | null>(null);
  const [rollbackReason, setRollbackReason] = useState("");
  const [rollingBack, setRollingBack] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchSurveyImportBatches()
      .then((res) => {
        if (!cancelled) setBatches([...res.items]);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setFeedback({
            type: "error",
            text: error instanceof ApiError ? error.message : "Gagal memuat riwayat batch impor survei.",
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingBatches(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setPreview(null);
    setFeedback(null);
  }

  async function handlePreview(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;
    setParsing(true);
    setFeedback(null);
    try {
      const res = await previewSurveyImport(selectedFile, mode);
      setPreview(res);
    } catch (error) {
      setPreview(null);
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal memproses pratinjau berkas Excel/CSV.",
      });
    } finally {
      setParsing(false);
    }
  }

  async function handleCommit() {
    if (!preview) return;
    setCommitting(true);
    setFeedback(null);
    try {
      const res = await commitSurveyImport({
        previewToken: preview.previewToken,
        mode: preview.mode,
      });
      setPreview(null);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setFeedback({
        type: "success",
        text: `Batch ${res.batchCode} berhasil di-commit (${res.importedCount} baris survei diimpor; mode ${res.mode}). Cache CSI diperbarui otomatis.`,
      });
      setReloadTick((n) => n + 1);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal melakukan commit impor survei.",
      });
    } finally {
      setCommitting(false);
    }
  }

  async function handleRollbackSubmit(e: FormEvent) {
    e.preventDefault();
    if (!rollbackTarget) return;
    setRollingBack(true);
    setFeedback(null);
    try {
      const res = await rollbackSurveyImportBatch(rollbackTarget.id, rollbackReason.trim());
      rollbackDialogRef.current?.close();
      setFeedback({
        type: "success",
        text: `Rollback terisolasi batch ${res.batchCode} berhasil (${res.deletedRecordCount} data survei impor dihapus; data organik & keluhan tetap utuh).`,
      });
      setReloadTick((n) => n + 1);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal melakukan rollback batch impor.",
      });
    } finally {
      setRollingBack(false);
    }
  }

  return (
    <div className="space-y-5">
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

      {/* Panel Upload & Pratinjau Impor */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Import Batch Excel / CSV Survei</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Mendukung template KAWAN LRS, CSV, dan workbook historis multi-sheet PT Len Railway Systems (`.xlsx`/`.csv`, maks. 15 MB).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void downloadSurveyImportTemplate()}
            className="shrink-0 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-[var(--c-lrs-blue)] hover:bg-blue-100"
          >
            Unduh Template Survei (.xlsx)
          </button>
        </div>

        <form onSubmit={handlePreview} className="space-y-4 text-sm">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-7">
              <label htmlFor="survey-import-file" className="mb-1 block text-xs font-bold text-slate-700">
                Pilih Berkas Excel (.xlsx) atau CSV (.csv) <span className="text-rose-500">*</span>
              </label>
              <input
                ref={fileInputRef}
                id="survey-import-file"
                name="file"
                type="file"
                required
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                onChange={handleFileChange}
                className="block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-2.5 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--c-lrs-blue)] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
              />
            </div>

            <div className="md:col-span-5">
              <label htmlFor="survey-import-mode" className="mb-1 block text-xs font-bold text-slate-700">
                Mode Impor
              </label>
              <select
                id="survey-import-mode"
                name="mode"
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value as ImportBatchMode);
                  setPreview(null);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="APPEND">APPEND — Tambahkan baris baru (deduplikasi penuh)</option>
                <option value="REPLACE">REPLACE — Ganti data impor Excel lama (data organik aman)</option>
              </select>
              <p className="mt-1 text-[11px] text-slate-500">
                Mode REPLACE hanya mengganti data hasil impor Excel sebelumnya; data survei organik publik &amp; keluhan tetap terlindungi.
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!selectedFile || parsing}
              className="kawan-btn-primary rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {parsing ? "Memeriksa Berkas..." : "1. Pratinjau & Validasi Berkas"}
            </button>
          </div>
        </form>

        {/* Hasil Pratinjau + Panel "Penyesuaian Otomatis Diterapkan" */}
        {preview && (
          <div className="space-y-4 rounded-2xl border border-blue-200 bg-blue-50/35 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Pratinjau Impor: <span className="font-mono text-[var(--c-lrs-blue)]">{preview.fileName}</span>
                </h3>
                <p className="text-[11px] text-slate-600">
                  Format terdeteksi: <strong className="uppercase">{preview.detectedFormat}</strong> · Mode:{" "}
                  <strong>{preview.mode}</strong> · Kat A: {preview.breakdown.A}, B: {preview.breakdown.B}, C:{" "}
                  {preview.breakdown.C}
                </p>
              </div>
              <button
                type="button"
                disabled={committing || preview.validCount === 0}
                onClick={() => void handleCommit()}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-50"
              >
                {committing ? "Menyimpan Batch..." : `2. Commit ${preview.validCount} Baris Valid`}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-emerald-200 bg-white p-2.5">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Valid Siap Impor</span>
                <p className="font-mono text-lg font-black text-emerald-700 tabular-nums">{preview.validCount}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Duplikat Dilewati</span>
                <p className="font-mono text-lg font-black text-slate-700 tabular-nums">{preview.duplicateCount}</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-white p-2.5">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Peringatan</span>
                <p className="font-mono text-lg font-black text-amber-700 tabular-nums">{preview.warningCount}</p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-white p-2.5">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Baris Error</span>
                <p className="font-mono text-lg font-black text-rose-700 tabular-nums">{preview.errorCount}</p>
              </div>
            </div>

            {/* Panel "Penyesuaian Otomatis Diterapkan" */}
            {preview.autoAdjustments.length > 0 && (
              <div className="rounded-xl border border-sky-200 bg-white p-3.5">
                <h4 className="text-xs font-extrabold text-[var(--c-lrs-blue)]">
                  Penyesuaian Otomatis Diterapkan ({preview.autoAdjustments.length})
                </h4>
                <ul className="mt-2 space-y-1 text-xs text-slate-700">
                  {preview.autoAdjustments.map((adj) => (
                    <li key={adj.code} className="flex items-center justify-between gap-2">
                      <span>• {adj.label}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums">
                        {adj.count}x
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.errors.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-900">
                <p className="font-bold">Daftar Baris Error (maks. 30 ditampilkan):</p>
                <ul className="mt-1 list-disc pl-5">
                  {preview.errors.slice(0, 10).map((err, i) => (
                    <li key={`${err.row}-${i}`}>
                      Baris {err.row}: {err.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Tabel Riwayat Batch Impor Survei (`IMP-SRV-*`) + Rollback 1-Klik */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-extrabold text-slate-900">Riwayat Batch Impor Survei (IMP-SRV-*)</h2>
          <p className="text-xs text-slate-500">
            Rollback terisolasi hanya menghapus baris survei milik batch terkait tanpa menyentuh data organik maupun keluhan.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {loadingBatches ? (
            <p className="p-5 text-center text-xs text-slate-500">Memuat riwayat batch impor...</p>
          ) : batches.length === 0 ? (
            <p className="p-5 text-center text-xs text-slate-500">Belum ada riwayat batch impor survei.</p>
          ) : (
            batches.map((b) => (
              <div key={b.id} className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-extrabold text-[var(--c-lrs-blue)]">{b.batchCode}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                      {b.mode}
                    </span>
                    <span
                      className={[
                        "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                        b.status === "COMMITTED"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-slate-100 text-slate-600",
                      ].join(" ")}
                    >
                      {b.status === "COMMITTED" ? "Aktif (Committed)" : "Di-Rollback"}
                    </span>
                  </div>
                  <p className="truncate text-xs font-semibold text-slate-800">{b.fileName}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    Diimpor: <strong>{b.importedCount}</strong> · Duplikat: {b.duplicateSkipped} · Oleh:{" "}
                    {b.createdByName ?? "Admin"} · {b.createdAtWib}
                  </p>
                  {b.rollbackReason && (
                    <p className="text-[11px] text-amber-800">
                      Alasan rollback ({b.rolledBackAtWib}): {b.rollbackReason}
                    </p>
                  )}
                </div>

                {b.status === "COMMITTED" && (
                  <button
                    type="button"
                    onClick={() => {
                      setRollbackTarget(b);
                      setRollbackReason("");
                      rollbackDialogRef.current?.showModal();
                    }}
                    className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    Rollback 1-Klik
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Dialog Konfirmasi Rollback 1-Klik */}
      <dialog
        ref={rollbackDialogRef}
        aria-labelledby="rollback-batch-title"
        className="m-auto w-[min(94vw,28rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
      >
        <form onSubmit={handleRollbackSubmit} className="space-y-4 p-5">
          <div>
            <h3 id="rollback-batch-title" className="text-base font-bold text-slate-900">
              Rollback Batch Impor Survei?
            </h3>
            {rollbackTarget && (
              <p className="mt-1 text-xs text-slate-600">
                Batch <strong className="font-mono">{rollbackTarget.batchCode}</strong> ({rollbackTarget.importedCount}{" "}
                baris survei impor) akan dibatalkan secara terisolasi. Data survei organik publik dan tabel keluhan
                tidak akan tersentuh.
              </p>
            )}
          </div>
          <div>
            <label htmlFor="rollback-reason-input" className="mb-1 block text-xs font-bold text-slate-700">
              Alasan Rollback <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="rollback-reason-input"
              name="reason"
              required
              minLength={3}
              rows={3}
              value={rollbackReason}
              onChange={(e) => setRollbackReason(e.target.value)}
              placeholder="Contoh: Revisi berkas Excel karena kolom periode belum sesuai."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => rollbackDialogRef.current?.close()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={rollingBack}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {rollingBack ? "Memproses Rollback..." : "Konfirmasi Rollback"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
