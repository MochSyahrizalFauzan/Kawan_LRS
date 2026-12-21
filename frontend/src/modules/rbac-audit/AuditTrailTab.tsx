"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AUDIT_MODULE_VALUES, type AuditLogExportFormat, type AuditLogListItem } from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { downloadAuditLogsExport, fetchAuditLogs } from "./api";

function formatJsonPreview(val: unknown): string {
  if (val === null || val === undefined) return "— (tidak ada payload)";
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
}

export function AuditTrailTab() {
  const [logs, setLogs] = useState<AuditLogListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [moduleFilter, setModuleFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [searchFilter, setSearchFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<AuditLogExportFormat | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const diffDialogRef = useRef<HTMLDialogElement>(null);
  const [selectedLog, setSelectedLog] = useState<AuditLogListItem | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAuditLogs({
        module: moduleFilter || undefined,
        action: actionFilter.trim() || undefined,
        search: searchFilter.trim() || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page,
        pageSize: 20,
      });
      setLogs([...res.items]);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (error) {
      setErrorMsg(error instanceof ApiError ? error.message : "Gagal memuat Audit Trail global.");
    } finally {
      setLoading(false);
    }
  }, [moduleFilter, actionFilter, searchFilter, dateFrom, dateTo, page]);

  useEffect(() => {
    let cancelled = false;
    fetchAuditLogs({
      module: moduleFilter || undefined,
      action: actionFilter.trim() || undefined,
      search: searchFilter.trim() || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      page,
      pageSize: 20,
    })
      .then((res) => {
        if (cancelled) return;
        setLogs([...res.items]);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        setErrorMsg(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setErrorMsg(error instanceof ApiError ? error.message : "Gagal memuat Audit Trail global.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [moduleFilter, actionFilter, searchFilter, dateFrom, dateTo, page]);

  async function handleExport(format: AuditLogExportFormat) {
    setExporting(format);
    setErrorMsg(null);
    try {
      await downloadAuditLogsExport(
        {
          module: moduleFilter || undefined,
          action: actionFilter.trim() || undefined,
          search: searchFilter.trim() || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        },
        format,
      );
      await loadLogs();
    } catch (error) {
      setErrorMsg(error instanceof ApiError ? error.message : `Gagal mengekspor Audit Trail (${format}).`);
    } finally {
      setExporting(null);
    }
  }

  function handleResetFilters() {
    setModuleFilter("");
    setActionFilter("");
    setSearchFilter("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  function openDiffModal(entry: AuditLogListItem) {
    setSelectedLog(entry);
    diffDialogRef.current?.showModal();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-[var(--c-lrs-blue-light)]/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-slate-800">
          <p className="font-bold text-[var(--c-lrs-blue)]">
            Audit Trail Global — Mode Read-Only (Append-Only ISO 9001 &amp; SMAP ISO 37001)
          </p>
          <p className="mt-0.5 text-slate-600">
            Seluruh aktivitas kritis tercatat permanen dengan stempel waktu <strong>WIB (Asia/Jakarta)</strong> dan
            tidak dapat diubah atau dihapus.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport("csv")}
            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            {exporting === "csv" ? "Mengekspor..." : "Unduh CSV"}
          </button>
          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport("xlsx")}
            className="min-h-[38px] rounded-xl bg-[var(--c-lrs-blue)] px-3 py-1.5 text-xs font-bold text-white hover:bg-[var(--c-lrs-blue-dark)] disabled:opacity-50"
          >
            {exporting === "xlsx" ? "Mengekspor..." : "Unduh Excel (.xlsx)"}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Filter Bar */}
      <div className="grid gap-2.5 rounded-2xl border border-[var(--c-border-subtle)] bg-white p-4 sm:grid-cols-2 lg:grid-cols-6">
        <select
          value={moduleFilter}
          onChange={(e) => {
            setPage(1);
            setModuleFilter(e.target.value);
          }}
          aria-label="Filter modul audit"
          className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700"
        >
          <option value="">Semua Modul</option>
          {AUDIT_MODULE_VALUES.map((mod) => (
            <option key={mod} value={mod}>
              {mod}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={actionFilter}
          onChange={(e) => {
            setPage(1);
            setActionFilter(e.target.value);
          }}
          placeholder="Filter aksi (mis. LOGIN)"
          aria-label="Filter aksi audit"
          className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
        />

        <input
          type="search"
          value={searchFilter}
          onChange={(e) => {
            setPage(1);
            setSearchFilter(e.target.value);
          }}
          placeholder="Cari pelaku / target / alasan..."
          aria-label="Cari log audit"
          className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
        />

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setPage(1);
            setDateFrom(e.target.value);
          }}
          aria-label="Dari tanggal WIB"
          className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
        />

        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setPage(1);
            setDateTo(e.target.value);
          }}
          aria-label="Sampai tanggal WIB"
          className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
        />

        <button
          type="button"
          onClick={handleResetFilters}
          className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          Reset Filter
        </button>
      </div>

      {/* Tabel Audit Trail Desktop + Kartu Mobile */}
      <div className="overflow-hidden rounded-2xl border border-[var(--c-border-subtle)] bg-white shadow-2xs">
        <div tabIndex={0} role="region" aria-label="Tabel Audit Trail Global" className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-bold text-slate-600 uppercase">
                <th className="px-4 py-3">Waktu (WIB)</th>
                <th className="px-4 py-3">Pelaku</th>
                <th className="px-4 py-3">Modul &amp; Aksi</th>
                <th className="px-4 py-3">Target &amp; Alasan</th>
                <th className="px-4 py-3 text-right">Payload</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Memuat catatan Audit Trail...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Belum ada entri Audit Trail pada filter aktif.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-700 tabular-nums">
                      {entry.timestampWib.replace("T", " ").replace("+07:00", " WIB")}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{entry.actorName}</div>
                      <div className="text-[11px] text-slate-500">{entry.actorEmail ?? entry.ipAddress ?? "-"}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                        {entry.module}
                      </span>
                      <div className="mt-1 font-mono text-[11px] font-semibold text-slate-800">{entry.action}</div>
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      <div className="truncate font-mono text-[11px] text-[var(--c-lrs-blue)]">
                        {entry.targetRef ?? entry.targetType ?? "-"}
                      </div>
                      <div className="line-clamp-2 text-[11px] text-slate-600">{entry.reason ?? "-"}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openDiffModal(entry)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Detail Diff
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Kartu Mobile (< md) */}
        <div className="divide-y divide-slate-100 md:hidden">
          {loading ? (
            <p className="p-4 text-center text-sm text-slate-500">Memuat Audit Trail...</p>
          ) : logs.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">Belum ada entri log.</p>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="space-y-1.5 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                    {entry.module}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    {entry.timestampWib.replace("T", " ").replace("+07:00", " WIB")}
                  </span>
                </div>
                <p className="font-mono font-bold text-slate-900">{entry.action}</p>
                <p className="text-slate-600">
                  <strong>{entry.actorName}</strong> · {entry.targetRef ?? "-"}
                </p>
                {entry.reason && <p className="text-slate-500">{entry.reason}</p>}
                <button
                  type="button"
                  onClick={() => openDiffModal(entry)}
                  className="mt-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                >
                  Lihat Payload Diff
                </button>
              </div>
            ))
          )}
        </div>

        {/* Paginasi */}
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
          <span className="tabular-nums">Total {total} catatan audit</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold disabled:opacity-40"
            >
              Prev
            </button>
            <span className="tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Native <dialog>: Detail Diff Before / After Payload */}
      <dialog
        ref={diffDialogRef}
        aria-labelledby="audit-diff-title"
        className="m-auto max-h-[86dvh] w-[min(96vw,760px)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        <div className="kawan-light-rail w-full" />
        <div className="flex max-h-[calc(86dvh-3px)] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
            <div>
              <h1 id="audit-diff-title" className="text-base font-bold text-slate-900">
                Detail Audit — {selectedLog?.action}
              </h1>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                {selectedLog?.timestampWib} · Pelaku: {selectedLog?.actorName} ({selectedLog?.ipAddress ?? "-"})
              </p>
            </div>
            <button
              type="button"
              onClick={() => diffDialogRef.current?.close()}
              aria-label="Tutup detail audit"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              ✕
            </button>
          </div>

          <div className="grid flex-1 gap-4 overflow-y-auto p-6 md:grid-cols-2">
            <div>
              <h2 className="mb-1.5 text-xs font-bold tracking-wide text-slate-600 uppercase">Payload Sebelum</h2>
              <pre className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-800">
                {formatJsonPreview(selectedLog?.beforePayload)}
              </pre>
            </div>
            <div>
              <h2 className="mb-1.5 text-xs font-bold tracking-wide text-slate-600 uppercase">Payload Sesudah</h2>
              <pre className="max-h-72 overflow-auto rounded-xl border border-blue-200 bg-blue-50/40 p-3 font-mono text-[11px] text-slate-900">
                {formatJsonPreview(selectedLog?.afterPayload)}
              </pre>
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-100 px-6 py-3">
            <button
              type="button"
              onClick={() => diffDialogRef.current?.close()}
              className="min-h-[38px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white"
            >
              Tutup
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
