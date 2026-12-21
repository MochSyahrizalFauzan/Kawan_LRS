"use client";

import { useEffect, useState } from "react";
import type { QrLinkListItem, QrScanLogItem, QrVisitStatus } from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { fetchQrScanLogs } from "./api";

export interface QrScanLogsDialogProps {
  readonly qrLink: QrLinkListItem | null;
  readonly dialogRef: React.RefObject<HTMLDialogElement | null>;
}

export function QrScanLogsDialog({ qrLink, dialogRef }: QrScanLogsDialogProps) {
  const [statusFilter, setStatusFilter] = useState<QrVisitStatus | "">("");
  const [page, setPage] = useState(1);
  const [logs, setLogs] = useState<QrScanLogItem[]>([]);
  const [liveQr, setLiveQr] = useState<QrLinkListItem | null>(qrLink);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!qrLink?.id) return;
    let cancelled = false;
    fetchQrScanLogs(qrLink.id, { status: statusFilter, page, pageSize: 15 })
      .then((res) => {
        if (cancelled) return;
        setLiveQr(res.qrLink);
        setLogs([...res.items]);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        setErrorMsg(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setErrorMsg(error instanceof ApiError ? error.message : "Gagal memuat log pemindaian QR.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [qrLink?.id, statusFilter, page]);

  const active = liveQr ?? qrLink;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="qr-logs-dialog-title"
      className="m-auto w-[min(95vw,46rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
    >
      {active && (
        <div className="flex max-h-[88vh] flex-col">
          <div className="h-1 w-full bg-gradient-to-r from-[#003B73] via-sky-500 to-[#D32F2F]" aria-hidden="true" />

          <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-[var(--c-lrs-blue)] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                  {active.qrCodeLabel}
                </span>
                <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                  /q/{active.shortCode}
                </span>
              </div>
              <h3 id="qr-logs-dialog-title" className="mt-1 truncate text-base font-extrabold text-slate-900">
                Monitoring Log Scan &amp; Konversi
              </h3>
              <p className="truncate text-xs text-slate-500">{active.project?.name ?? active.title}</p>
            </div>

            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Tutup dialog log"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
            >
              ✕
            </button>
          </div>

          {/* KPI Funnel */}
          <div className="grid grid-cols-2 gap-2.5 border-b border-slate-100 bg-slate-50/40 px-5 py-3.5 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-2.5">
              <span className="block text-[10px] font-bold text-slate-400 uppercase">Dibuka / Scan</span>
              <span className="mt-0.5 block font-mono text-lg font-black text-sky-700 tabular-nums">
                {active.openCount}x
              </span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-2.5">
              <span className="block text-[10px] font-bold text-slate-400 uppercase">Selesai Kirim</span>
              <span className="mt-0.5 block font-mono text-lg font-black text-emerald-600 tabular-nums">
                {active.submitCount}x
              </span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-2.5">
              <span className="block text-[10px] font-bold text-slate-400 uppercase">Konversi</span>
              <span className="mt-0.5 block font-mono text-lg font-black text-[var(--c-lrs-blue)] tabular-nums">
                {active.conversionRatePct}%
              </span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-2.5">
              <span className="block text-[10px] font-bold text-slate-400 uppercase">Perangkat Akhir</span>
              <span className="mt-1 block truncate text-sm font-extrabold text-slate-800">
                {active.lastDevice ?? "—"}
              </span>
            </div>
          </div>

          {/* Filter & Daftar Log */}
          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600">
                Riwayat Sesi Kunjungan ({total} entri)
              </span>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-xs">
                {(
                  [
                    { value: "", label: "Semua" },
                    { value: "SUBMITTED", label: "Selesai Kirim" },
                    { value: "OPENED", label: "Belum Submit" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setStatusFilter(opt.value);
                      setPage(1);
                    }}
                    className={[
                      "rounded-lg px-2.5 py-1 font-bold transition-colors",
                      statusFilter === opt.value
                        ? "bg-[var(--c-lrs-blue)] text-white"
                        : "text-slate-600 hover:text-slate-900",
                    ].join(" ")}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {errorMsg}
              </div>
            )}

            {loading ? (
              <p className="py-6 text-center text-xs text-slate-500">Memuat riwayat kunjungan...</p>
            ) : logs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
                Belum ada riwayat pemindaian untuk tautan QR ini.
              </p>
            ) : (
              <div className="space-y-2">
                {logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-800">{log.visitCode}</span>
                        <span
                          className={[
                            "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                            log.status === "SUBMITTED"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-sky-200 bg-sky-50 text-sky-800",
                          ].join(" ")}
                        >
                          {log.status === "SUBMITTED" ? "Selesai Dikirim" : "Dibuka"}
                        </span>
                        <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {log.deviceType ?? "Unknown"}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Dibuka: <span className="font-mono">{log.openedAtWib}</span>
                        {log.submittedAtWib && (
                          <>
                            {" "}· Dikirim: <span className="font-mono">{log.submittedAtWib}</span>
                          </>
                        )}
                      </p>
                    </div>
                    {log.durationSeconds !== null && (
                      <span className="shrink-0 font-mono text-[11px] font-bold text-slate-600 tabular-nums">
                        Durasi: {log.durationSeconds} dtk
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold disabled:opacity-50"
              >
                Prev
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
                Next
              </button>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
