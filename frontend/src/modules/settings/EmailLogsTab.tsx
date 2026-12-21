"use client";

import { useEffect, useRef, useState } from "react";
import type { EmailLogItem } from "@kawan-lrs/shared";
import { fetchEmailLogs, purgeEmailLogs } from "./api";

function statusClass(status: EmailLogItem["status"]): string {
  switch (status) {
    case "SENT":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "LOGGED":
      return "border-blue-200 bg-blue-50 text-[var(--c-lrs-blue)]";
    case "FAILED":
      return "border-rose-200 bg-rose-50 text-[#D32F2F]";
    default:
      return "border-amber-200 bg-amber-50 text-amber-800";
  }
}

export function EmailLogsTab() {
  const purgeDialogRef = useRef<HTMLDialogElement>(null);

  const [eventType, setEventType] = useState("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<readonly EmailLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [reloadSeq, setReloadSeq] = useState(0);

  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeMode, setPurgeMode] = useState<"OLDER_THAN_30D" | "ALL">("OLDER_THAN_30D");
  const [purging, setPurging] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchEmailLogs({ eventType, status, search, page, pageSize: 15 })
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setTotal(res.meta.total);
        setTotalPages(res.meta.totalPages);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setNotice({
            kind: "error",
            text: err instanceof Error ? err.message : "Gagal memuat log pengiriman email.",
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventType, status, search, page, reloadSeq]);

  useEffect(() => {
    const el = purgeDialogRef.current;
    if (!el) return;
    if (purgeOpen) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [purgeOpen]);

  async function handleConfirmPurge() {
    setPurging(true);
    setNotice(null);
    try {
      const res = await purgeEmailLogs({ mode: purgeMode });
      setPurgeOpen(false);
      setPage(1);
      setReloadSeq((n) => n + 1);
      setNotice({
        kind: "success",
        text: `Pembersihan log selesai: ${res.deletedCount} entri log email dihapus (${res.mode}).`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal membersihkan log email.",
      });
    } finally {
      setPurging(false);
    }
  }

  return (
    <div className="space-y-4">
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

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Log Pengiriman Email ({total})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Riwayat pengiriman notifikasi (QUEUED, SENT, LOGGED, FAILED) berstempel WIB.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPurgeOpen(true)}
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
          >
            Bersihkan Log Lama
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4 text-xs">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari email, subjek, referensi..."
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 sm:col-span-2"
          />
          <select
            aria-label="Filter Event Email"
            value={eventType}
            onChange={(e) => {
              setEventType(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
          >
            <option value="all">Semua Event</option>
            <option value="SURVEY_SUBMITTED">SURVEY_SUBMITTED</option>
            <option value="SURVEY_LOW_SCORE">SURVEY_LOW_SCORE</option>
            <option value="COMPLAINT_SUBMITTED">COMPLAINT_SUBMITTED</option>
            <option value="SLA_BREACH_ALERT">SLA_BREACH_ALERT</option>
            <option value="TEST_EMAIL">TEST_EMAIL</option>
          </select>
          <select
            aria-label="Filter Status Email"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
          >
            <option value="all">Semua Status</option>
            <option value="SENT">SENT</option>
            <option value="LOGGED">LOGGED</option>
            <option value="QUEUED">QUEUED</option>
            <option value="FAILED">FAILED</option>
          </select>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500">Memuat log email...</p>
        ) : items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            Belum ada riwayat log pengiriman email yang sesuai filter.
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase">
                    <th className="px-3 py-2.5">Waktu WIB</th>
                    <th className="px-3 py-2.5">Event &amp; Driver</th>
                    <th className="px-3 py-2.5">Penerima &amp; Subjek</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((log) => (
                    <tr key={log.id}>
                      <td className="px-3 py-2.5 whitespace-nowrap text-[11px] text-slate-600">
                        {log.createdAtWib}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <p className="font-mono text-[11px] font-bold text-slate-800">{log.eventType}</p>
                        <p className="text-[10px] text-slate-500 uppercase">
                          Driver: {log.driver} · Percobaan: {log.attemptCount}x
                        </p>
                      </td>
                      <td className="max-w-md px-3 py-2.5">
                        <p className="font-bold text-slate-900">{log.recipientEmail}</p>
                        <p className="truncate text-[11px] text-slate-600">{log.subject}</p>
                        {log.errorMessage && (
                          <p className="mt-0.5 text-[11px] font-semibold text-rose-700">
                            Error: {log.errorMessage}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusClass(log.status)}`}
                        >
                          {log.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-2.5 md:hidden">
              {items.map((log) => (
                <article key={log.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-slate-800">{log.eventType}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusClass(log.status)}`}
                    >
                      {log.status}
                    </span>
                  </div>
                  <p className="mt-1 font-bold text-slate-900">{log.recipientEmail}</p>
                  <p className="text-[11px] text-slate-600">{log.subject}</p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {log.createdAtWib} · {log.driver.toUpperCase()}
                  </p>
                  {log.errorMessage && (
                    <p className="mt-1 text-[11px] font-semibold text-rose-700">{log.errorMessage}</p>
                  )}
                </article>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
              <span className="text-slate-600">
                Halaman <strong>{page}</strong> dari <strong>{totalPages}</strong>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold text-slate-700 disabled:opacity-40"
                >
                  ← Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold text-slate-700 disabled:opacity-40"
                >
                  Berikutnya →
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      <dialog
        ref={purgeDialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setPurgeOpen(false);
        }}
        className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-2xl backdrop:bg-slate-900/60"
      >
        <div className="space-y-4">
          <h3 className="text-sm font-extrabold text-slate-900">Bersihkan Log Pengiriman Email</h3>
          <p className="text-slate-600">
            Pilih cakupan log yang ingin dibersihkan. Aksi ini tercatat pada Audit Trail Global.
          </p>
          <div className="space-y-2">
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-3">
              <input
                type="radio"
                name="purge-mode"
                checked={purgeMode === "OLDER_THAN_30D"}
                onChange={() => setPurgeMode("OLDER_THAN_30D")}
              />
              <span>Hapus log lebih lama dari 30 hari (Disarankan)</span>
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/40 p-3">
              <input
                type="radio"
                name="purge-mode"
                checked={purgeMode === "ALL"}
                onChange={() => setPurgeMode("ALL")}
              />
              <span className="font-semibold text-rose-800">Hapus seluruh riwayat log email</span>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPurgeOpen(false)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={purging}
              onClick={handleConfirmPurge}
              className="rounded-xl bg-[#D32F2F] px-3.5 py-2 font-bold text-white disabled:opacity-50"
            >
              {purging ? "Membersihkan..." : "Bersihkan Sekarang"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
