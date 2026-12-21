"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ComplaintImportBatchItem,
  ComplaintImportPreviewResponse,
  ImportBatchMode,
} from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import {
  commitComplaintImport,
  downloadComplaintImportTemplate,
  fetchComplaintImportBatches,
  previewComplaintImport,
  rollbackComplaintImportBatch,
} from "./api";

export interface ComplaintImportTabProps {
  readonly onDataChanged: () => void;
}

export function ComplaintImportTab({ onDataChanged }: ComplaintImportTabProps) {
  const rollbackDialogRef = useRef<HTMLDialogElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<ImportBatchMode>("APPEND");
  const [preview, setPreview] = useState<ComplaintImportPreviewResponse | null>(null);
  const [batches, setBatches] = useState<readonly ComplaintImportBatchItem[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(true);

  const [busy, setBusy] = useState<"template" | "preview" | "commit" | "rollback" | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const [rollbackTarget, setRollbackTarget] = useState<ComplaintImportBatchItem | null>(null);
  const [rollbackReason, setRollbackReason] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetchComplaintImportBatches()
      .then((res) => {
        if (!cancelled) setBatches(res.items);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingBatches(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const el = rollbackDialogRef.current;
    if (!el) return;
    if (rollbackTarget) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [rollbackTarget]);

  async function reloadBatches() {
    const res = await fetchComplaintImportBatches();
    setBatches(res.items);
  }

  async function handleDownloadTemplate() {
    setBusy("template");
    setNotice(null);
    try {
      await downloadComplaintImportTemplate();
      setNotice({ kind: "success", text: "Template Import Keluhan (.xlsx) berhasil diunduh." });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal mengunduh template keluhan.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handlePreview() {
    if (!file) {
      setNotice({ kind: "error", text: "Pilih berkas .xlsx atau .csv terlebih dahulu." });
      return;
    }
    setBusy("preview");
    setNotice(null);
    setPreview(null);
    try {
      const res = await previewComplaintImport(file, mode);
      setPreview(res);
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof ApiError || err instanceof Error ? err.message : "Gagal mempratinjau berkas.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleCommit() {
    if (!preview) return;
    setBusy("commit");
    setNotice(null);
    try {
      const res = await commitComplaintImport({
        previewToken: preview.previewToken,
        mode,
      });
      setPreview(null);
      setFile(null);
      await reloadBatches();
      onDataChanged();
      setNotice({
        kind: "success",
        text: `Batch ${res.batchCode} berhasil di-commit (${res.importedCount} keluhan diimpor; mode ${res.mode}).`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof ApiError || err instanceof Error ? err.message : "Gagal commit batch keluhan.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleConfirmRollback(e: React.FormEvent) {
    e.preventDefault();
    if (!rollbackTarget) return;
    setBusy("rollback");
    setNotice(null);
    try {
      const res = await rollbackComplaintImportBatch(rollbackTarget.id, rollbackReason.trim());
      setRollbackTarget(null);
      setRollbackReason("");
      await reloadBatches();
      onDataChanged();
      setNotice({
        kind: "success",
        text: `Rollback terisolasi batch ${res.batchCode} berhasil (${res.deletedRecordCount} keluhan impor dihapus; data organik & survei tetap utuh).`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof ApiError || err instanceof Error ? err.message : "Gagal rollback batch keluhan.",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div
          role="status"
          className={[
            "rounded-2xl border px-4 py-3 text-xs font-semibold",
            notice.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700",
          ].join(" ")}
        >
          {notice.text}
        </div>
      )}

      {/* Panel Upload & Pratinjau */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Import Batch Excel Keluhan (`IMP-KLH-*`)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Pipeline terisolasi khusus keluhan. Mendukung `.xlsx`, `.csv`, dan sheet `Keluhan` rekap lama PT Len Railway Systems.
            </p>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleDownloadTemplate}
            className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-[var(--c-lrs-blue)] hover:bg-blue-100 disabled:opacity-50"
          >
            {busy === "template" ? "Mengunduh..." : "Unduh Template Keluhan (.xlsx)"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <label className="block space-y-1.5 text-xs">
              <span className="font-bold text-slate-700">Pilih Berkas Keluhan (.xlsx / .csv)</span>
              <input
                type="file"
                accept=".xlsx,.csv"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setPreview(null);
                }}
                className="block w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--c-lrs-blue)] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
              />
            </label>
          </div>
          <div>
            <label className="block space-y-1.5 text-xs">
              <span className="font-bold text-slate-700">Mode Impor</span>
              <select
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value as ImportBatchMode);
                  setPreview(null);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800"
              >
                <option value="APPEND">APPEND — Tambah batch baru</option>
                <option value="REPLACE">REPLACE — Ganti impor Excel lama</option>
              </select>
            </label>
          </div>
        </div>

        <p className="text-[11px] text-slate-500">
          Catatan: Mode <strong>REPLACE</strong> hanya mengganti data keluhan hasil impor Excel sebelumnya; keluhan organik portal publik &amp; input manual admin tetap terlindungi 100%.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!file || busy !== null}
            onClick={handlePreview}
            className="rounded-xl bg-[var(--c-lrs-blue)] px-4 py-2.5 text-xs font-bold text-white hover:bg-[var(--c-lrs-blue-dark)] disabled:opacity-50"
          >
            {busy === "preview" ? "Memvalidasi..." : "1. Pratinjau & Validasi Berkas"}
          </button>

          {preview && preview.validCount > 0 && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleCommit}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy === "commit" ? "Menyimpan..." : `2. Commit ${preview.validCount} Baris Valid`}
            </button>
          )}
        </div>

        {preview && (
          <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4 text-xs">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-emerald-200 bg-white p-3">
                <p className="text-[10px] font-bold text-slate-500 uppercase">Valid Siap Impor</p>
                <p className="mt-1 text-lg font-black text-emerald-700">{preview.validCount}</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-white p-3">
                <p className="text-[10px] font-bold text-slate-500 uppercase">Duplikat Dilewati</p>
                <p className="mt-1 text-lg font-black text-amber-700">{preview.duplicateCount}</p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-white p-3">
                <p className="text-[10px] font-bold text-slate-500 uppercase">Baris Error</p>
                <p className="mt-1 text-lg font-black text-rose-700">{preview.errorCount}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="text-[10px] font-bold text-slate-500 uppercase">Distribusi Status</p>
                <p className="mt-1 text-[11px] font-bold text-slate-800">
                  Open: {preview.breakdown.OPEN} · Proses: {preview.breakdown.IN_PROGRESS} · Selesai:{" "}
                  {preview.breakdown.RESOLVED}
                </p>
              </div>
            </div>

            {preview.autoAdjustments.length > 0 && (
              <div className="rounded-xl border border-blue-200 bg-white p-3.5">
                <p className="font-extrabold text-[var(--c-lrs-blue)]">
                  Penyesuaian Otomatis Diterapkan ({preview.autoAdjustments.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-slate-700">
                  {preview.autoAdjustments.map((adj) => (
                    <li key={adj.code}>
                      {adj.label} ({adj.count}x)
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview.errors.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-white p-3.5">
                <p className="font-extrabold text-rose-700">Baris Ditolak ({preview.errors.length})</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-rose-700">
                  {preview.errors.slice(0, 8).map((err, i) => (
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

      {/* Riwayat Batch Impor Keluhan */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <h3 className="text-sm font-extrabold text-slate-900">
          Riwayat Batch Impor Keluhan (`IMP-KLH-*`)
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Rollback 1-klik hanya menghapus keluhan dari batch terpilih dan tidak pernah menyentuh data survei.
        </p>

        {loadingBatches ? (
          <p className="mt-4 text-xs text-slate-500">Memuat riwayat batch...</p>
        ) : batches.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            Belum ada riwayat batch impor keluhan.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase">
                  <th className="px-3 py-2.5">Kode Batch</th>
                  <th className="px-3 py-2.5">Berkas &amp; Mode</th>
                  <th className="px-3 py-2.5">Hasil</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <p className="font-mono font-bold text-[var(--c-lrs-blue)]">{b.batchCode}</p>
                      <p className="text-[11px] text-slate-500">{b.createdAtWib}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-800">{b.fileName}</p>
                      <p className="text-[11px] text-slate-500">
                        Mode: {b.mode} · Oleh: {b.createdByName ?? "Sistem"}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[11px]">
                      Diimpor: <strong>{b.importedCount}</strong> · Duplikat: {b.duplicateSkipped} ·
                      Error: {b.errorCount}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {b.status === "COMMITTED" ? (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                          Aktif (Committed)
                        </span>
                      ) : (
                        <div>
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                            Di-Rollback
                          </span>
                          {b.rollbackReason && (
                            <p className="mt-0.5 max-w-xs truncate text-[10px] text-slate-500">
                              {b.rollbackReason}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {b.status === "COMMITTED" && (
                        <button
                          type="button"
                          onClick={() => {
                            setRollbackTarget(b);
                            setRollbackReason("");
                          }}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                        >
                          Rollback 1-Klik
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Dialog Konfirmasi Rollback */}
      <dialog
        ref={rollbackDialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setRollbackTarget(null);
        }}
        className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-2xl backdrop:bg-slate-900/60"
      >
        <form onSubmit={handleConfirmRollback} className="space-y-4">
          <h3 className="text-sm font-extrabold text-slate-900">
            Konfirmasi Rollback Batch {rollbackTarget?.batchCode}
          </h3>
          <p className="text-slate-600">
            Hanya <strong>{rollbackTarget?.importedCount ?? 0}</strong> tiket keluhan milik batch ini
            yang akan dihapus. Keluhan organik/manual dan seluruh data survei tetap utuh.
          </p>
          <label className="block space-y-1">
            <span className="font-bold text-slate-700">Alasan Rollback (Wajib) *</span>
            <textarea
              required
              minLength={5}
              rows={3}
              value={rollbackReason}
              onChange={(e) => setRollbackReason(e.target.value)}
              placeholder="Contoh: Format proyek pada file Excel perlu diperbaiki"
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRollbackTarget(null)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={busy === "rollback"}
              className="rounded-xl bg-[#D32F2F] px-3.5 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {busy === "rollback" ? "Memproses..." : "Ya, Rollback Batch"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
