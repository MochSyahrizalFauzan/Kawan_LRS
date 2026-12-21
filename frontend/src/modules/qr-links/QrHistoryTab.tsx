"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type {
  QrComputedStatus,
  QrLinkListItem,
  QrLinkSummaryKpi,
  QrLinkType,
} from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import { deleteQrLink, downloadQrCardPng, fetchQrLinks, revokeQrLink } from "./api";
import { QrCardPreview } from "./QrCardPreview";
import { QrScanLogsDialog } from "./QrScanLogsDialog";

const STATUS_STYLE: Record<QrComputedStatus, { label: string; className: string }> = {
  ACTIVE: {
    label: "Aktif",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  EXPIRED: {
    label: "Kedaluwarsa",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  REVOKED: {
    label: "Dicabut",
    className: "border-rose-200 bg-rose-50 text-rose-800",
  },
};

export interface QrHistoryTabProps {
  readonly reloadKey: number;
  readonly onSummaryChange?: (summary: QrLinkSummaryKpi) => void;
}

export function QrHistoryTab({ reloadKey, onSummaryChange }: QrHistoryTabProps) {
  const { hasPermission } = useAdminAuth();
  const canDownload = hasPermission("qr.download");
  const canRevoke = hasPermission("qr.create") || hasPermission("qr.delete");
  const canDelete = hasPermission("qr.delete");

  const [items, setItems] = useState<QrLinkListItem[]>([]);
  const [summary, setSummary] = useState<QrLinkSummaryKpi>({
    totalLinks: 0,
    activeLinks: 0,
    totalOpened: 0,
    totalSubmitted: 0,
    conversionRatePct: 0,
  });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<QrLinkType | "">("");
  const [statusFilter, setStatusFilter] = useState<QrComputedStatus | "">("");
  const [localReload, setLocalReload] = useState(0);

  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Dialogs
  const logsDialogRef = useRef<HTMLDialogElement>(null);
  const [selectedForLogs, setSelectedForLogs] = useState<QrLinkListItem | null>(null);

  const previewDialogRef = useRef<HTMLDialogElement>(null);
  const [selectedForPreview, setSelectedForPreview] = useState<QrLinkListItem | null>(null);

  const revokeDialogRef = useRef<HTMLDialogElement>(null);
  const [revokeTarget, setRevokeTarget] = useState<QrLinkListItem | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revoking, setRevoking] = useState(false);

  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<QrLinkListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchQrLinks({
      search: search.trim() || undefined,
      type: typeFilter,
      status: statusFilter,
      page,
      pageSize: 10,
    })
      .then((res) => {
        if (cancelled) return;
        setItems([...res.items]);
        setSummary(res.summary);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        onSummaryChange?.(res.summary);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFeedback({
          type: "error",
          text: error instanceof ApiError ? error.message : "Gagal memuat riwayat tautan QR.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, typeFilter, statusFilter, page, reloadKey, localReload, onSummaryChange]);

  async function handleCopyUrl(item: QrLinkListItem) {
    try {
      await navigator.clipboard.writeText(item.shortUrl);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 2000);
    } catch {
      setFeedback({ type: "error", text: "Gagal menyalin tautan QR." });
    }
  }

  async function handleRevokeSubmit(e: FormEvent) {
    e.preventDefault();
    if (!revokeTarget) return;
    setRevoking(true);
    setFeedback(null);
    try {
      await revokeQrLink(revokeTarget.id, { revokedReason: revokeReason.trim() });
      revokeDialogRef.current?.close();
      setFeedback({
        type: "success",
        text: `Tautan QR ${revokeTarget.qrCodeLabel} (/q/${revokeTarget.shortCode}) berhasil dicabut.`,
      });
      setLocalReload((n) => n + 1);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal mencabut tautan QR.",
      });
    } finally {
      setRevoking(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await deleteQrLink(deleteTarget.id);
      deleteDialogRef.current?.close();
      setFeedback({
        type: "success",
        text: `Tautan QR ${deleteTarget.qrCodeLabel} berhasil dihapus permanen.`,
      });
      setLocalReload((n) => n + 1);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal menghapus tautan QR.",
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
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

      {/* 4 Mini KPI Pelacakan QR */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="block text-[11px] font-bold text-slate-500 uppercase">Total Tautan</span>
          <span className="mt-1 block font-mono text-2xl font-black text-[var(--c-lrs-blue)] tabular-nums">
            {summary.totalLinks}
          </span>
          <span className="text-[11px] text-slate-400">{summary.activeLinks} tautan aktif</span>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="block text-[11px] font-bold text-slate-500 uppercase">Total Dibuka / Scan</span>
          <span className="mt-1 block font-mono text-2xl font-black text-sky-700 tabular-nums">
            {summary.totalOpened}x
          </span>
          <span className="text-[11px] text-slate-400">Akumulasi kunjungan</span>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <span className="block text-[11px] font-bold text-slate-500 uppercase">Selesai Dikirim</span>
          <span className="mt-1 block font-mono text-2xl font-black text-emerald-600 tabular-nums">
            {summary.totalSubmitted}x
          </span>
          <span className="text-[11px] text-slate-400">Survei terkonversi</span>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-2xs">
          <span className="block text-[11px] font-bold text-[var(--c-lrs-blue)] uppercase">Konversi Rata-Rata</span>
          <span className="mt-1 block font-mono text-2xl font-black text-[var(--c-lrs-blue)] tabular-nums">
            {summary.conversionRatePct}%
          </span>
          <span className="text-[11px] text-slate-500">Rasio submit vs scan</span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="md:col-span-6">
            <label htmlFor="qr-history-search" className="sr-only">
              Cari kode QR, short code, proyek, atau personel
            </label>
            <input
              id="qr-history-search"
              name="qrHistorySearch"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari kode QR, short code, nama proyek, atau personel..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="qr-history-type" className="sr-only">
              Filter tipe QR
            </label>
            <select
              id="qr-history-type"
              name="qrHistoryType"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as QrLinkType | "");
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
            >
              <option value="">Semua Tipe</option>
              <option value="PROJECT">Khusus Proyek</option>
              <option value="GENERAL">Umum (General)</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label htmlFor="qr-history-status" className="sr-only">
              Filter status QR
            </label>
            <select
              id="qr-history-status"
              name="qrHistoryStatus"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as QrComputedStatus | "");
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
            >
              <option value="">Semua Status</option>
              <option value="ACTIVE">Aktif</option>
              <option value="EXPIRED">Kedaluwarsa</option>
              <option value="REVOKED">Dicabut</option>
            </select>
          </div>
        </div>
      </div>

      {/* Tabel Desktop & Kartu Mobile */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-bold tracking-wider text-slate-600 uppercase">
                <th className="px-4 py-3">Kode & Tautan</th>
                <th className="px-4 py-3">Proyek / Mode Kategori</th>
                <th className="px-4 py-3 text-center">Status & Berlaku</th>
                <th className="px-4 py-3 text-right">Scan / Kirim / Konversi</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Memuat riwayat QR...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Belum ada tautan QR yang sesuai filter.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const st = STATUS_STYLE[item.status];
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-[var(--c-lrs-blue)]">
                            {item.qrCodeLabel}
                          </span>
                          {item.isSystemDefault && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                              Sistem
                            </span>
                          )}
                        </div>
                        <a
                          href={`/q/${encodeURIComponent(item.shortCode)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 block font-mono text-xs text-sky-700 hover:underline"
                        >
                          /q/{item.shortCode} ↗
                        </a>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-semibold text-slate-900">
                          {item.project ? item.project.name : item.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                            {item.categoryMode === "LOCKED" && item.lockedCategory
                              ? `Terkunci: Kategori ${item.lockedCategory}`
                              : "Terbuka (A/B/C)"}
                          </span>
                          {item.personnel && (
                            <span className="text-slate-500">PIC: {item.personnel.name}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center align-top">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${st.className}`}>
                          {st.label}
                        </span>
                        <div className="mt-1 font-mono text-[10px] text-slate-500">
                          {item.status === "REVOKED"
                            ? (item.revokedAtWib ?? "Dicabut")
                            : (item.expiresAtWib ?? "Permanen")}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right align-top font-mono text-xs tabular-nums">
                        <div className="font-bold text-slate-800">
                          {item.openCount} / {item.submitCount} ({item.conversionRatePct}%)
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {item.lastDevice ? `Terakhir: ${item.lastDevice}` : "Belum dibuka"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right align-top">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopyUrl(item)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            {copiedId === item.id ? "✓ Salin" : "Salin"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedForPreview(item);
                              previewDialogRef.current?.showModal();
                            }}
                            className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-[var(--c-lrs-blue)] hover:bg-blue-100"
                          >
                            Kartu
                          </button>
                          {canDownload && (
                            <button
                              type="button"
                              onClick={() => void downloadQrCardPng(item.id, item.shortCode)}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              PNG
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedForLogs(item);
                              logsDialogRef.current?.showModal();
                            }}
                            className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            Log Scan
                          </button>
                          {canRevoke && !item.isSystemDefault && item.status !== "REVOKED" && (
                            <button
                              type="button"
                              onClick={() => {
                                setRevokeTarget(item);
                                setRevokeReason("");
                                revokeDialogRef.current?.showModal();
                              }}
                              className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              Cabut
                            </button>
                          )}
                          {canDelete && !item.isSystemDefault && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteTarget(item);
                                deleteDialogRef.current?.showModal();
                              }}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Kartu Mobile (< lg) */}
        <div className="divide-y divide-slate-100 lg:hidden">
          {loading ? (
            <p className="p-4 text-center text-sm text-slate-500">Memuat riwayat QR...</p>
          ) : items.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">Belum ada tautan QR yang sesuai filter.</p>
          ) : (
            items.map((item) => {
              const st = STATUS_STYLE[item.status];
              return (
                <div key={item.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold text-[var(--c-lrs-blue)]">{item.qrCodeLabel}</p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900">
                        {item.project ? item.project.name : item.title}
                      </p>
                      <a
                        href={`/q/${encodeURIComponent(item.shortCode)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-xs text-sky-700 hover:underline"
                      >
                        /q/{item.shortCode} ↗
                      </a>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${st.className}`}>
                      {st.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold">
                      {item.categoryMode === "LOCKED" && item.lockedCategory
                        ? `Kategori ${item.lockedCategory}`
                        : "Terbuka"}
                    </span>
                    <span>
                      Scan: <strong>{item.openCount}</strong> · Submit: <strong>{item.submitCount}</strong> (
                      {item.conversionRatePct}%)
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl(item)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      {copiedId === item.id ? "✓ Tersalin" : "Salin"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedForPreview(item);
                        previewDialogRef.current?.showModal();
                      }}
                      className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-[var(--c-lrs-blue)]"
                    >
                      Kartu QR
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedForLogs(item);
                        logsDialogRef.current?.showModal();
                      }}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700"
                    >
                      Log Scan
                    </button>
                    {canRevoke && !item.isSystemDefault && item.status !== "REVOKED" && (
                      <button
                        type="button"
                        onClick={() => {
                          setRevokeTarget(item);
                          setRevokeReason("");
                          revokeDialogRef.current?.showModal();
                        }}
                        className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800"
                      >
                        Cabut
                      </button>
                    )}
                    {canDelete && !item.isSystemDefault && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTarget(item);
                          deleteDialogRef.current?.showModal();
                        }}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Paginasi */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
          <span className="tabular-nums">Total {total} tautan QR</span>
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

      {/* Dialog Pratinjau Kartu QR & Unduh PNG */}
      <dialog
        ref={previewDialogRef}
        aria-labelledby="qr-preview-dialog-title"
        className="m-auto w-[min(94vw,28rem)] rounded-2xl border border-slate-200 bg-slate-50 p-5 shadow-2xl backdrop:bg-slate-900/50"
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 id="qr-preview-dialog-title" className="text-sm font-extrabold text-slate-900">
            Pratinjau Kartu QR Siap Cetak
          </h3>
          <button
            type="button"
            onClick={() => previewDialogRef.current?.close()}
            aria-label="Tutup pratinjau kartu"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          >
            ✕
          </button>
        </div>
        <QrCardPreview qrLink={selectedForPreview} />
      </dialog>

      {/* Dialog Monitoring Log Scan */}
      <QrScanLogsDialog qrLink={selectedForLogs} dialogRef={logsDialogRef} />

      {/* Dialog Cabut QR */}
      <dialog
        ref={revokeDialogRef}
        aria-labelledby="revoke-qr-title"
        className="m-auto w-[min(94vw,28rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
      >
        <form onSubmit={handleRevokeSubmit} className="space-y-4 p-5">
          <div>
            <h3 id="revoke-qr-title" className="text-base font-bold text-slate-900">
              Cabut Tautan QR?
            </h3>
            {revokeTarget && (
              <p className="mt-1 text-xs text-slate-600">
                Tautan <strong className="font-mono">{revokeTarget.qrCodeLabel}</strong> (
                <code className="font-mono">/q/{revokeTarget.shortCode}</code>) akan segera berhenti menerima
                kunjungan klien. Riwayat log &amp; audit tetap tersimpan.
              </p>
            )}
          </div>
          <div>
            <label htmlFor="qr-revoke-reason" className="mb-1 block text-xs font-bold text-slate-700">
              Alasan Pencabutan <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="qr-revoke-reason"
              name="revokedReason"
              required
              minLength={3}
              rows={3}
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="Contoh: Periode pengambilan survei proyek sudah selesai."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => revokeDialogRef.current?.close()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={revoking}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              {revoking ? "Mencabut..." : "Cabut Tautan QR"}
            </button>
          </div>
        </form>
      </dialog>

      {/* Dialog Hapus QR (Khusus pemegang izin qr.delete) */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-qr-title"
        className="m-auto w-[min(94vw,28rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
      >
        <div className="space-y-4 p-5">
          <div>
            <h3 id="delete-qr-title" className="text-base font-bold text-slate-900">
              Hapus Permanen Tautan QR?
            </h3>
            {deleteTarget && (
              <p className="mt-1 text-xs text-slate-600">
                Tautan <strong className="font-mono">{deleteTarget.qrCodeLabel}</strong> beserta log scan-nya akan
                dihapus permanen. Respons survei yang sudah masuk tetap aman di database (Audit Hard-Lock).
              </p>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => deleteDialogRef.current?.close()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {deleting ? "Menghapus..." : "Hapus Permanen"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
