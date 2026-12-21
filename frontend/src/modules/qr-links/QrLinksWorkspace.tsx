"use client";

import { useEffect, useState } from "react";
import { COMPANY_NAME, type QrLinkListItem, type QrLinkSummaryKpi } from "@kawan-lrs/shared";
import { fetchQrLinks } from "./api";
import { QrGeneratorTab } from "./QrGeneratorTab";
import { QrHistoryTab } from "./QrHistoryTab";

type QrWorkspaceTab = "generator" | "history";

export function QrLinksWorkspace() {
  const [activeTab, setActiveTab] = useState<QrWorkspaceTab>("generator");
  const [generalQr, setGeneralQr] = useState<QrLinkListItem | null>(null);
  const [totalLinks, setTotalLinks] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchQrLinks({ type: "GENERAL", page: 1, pageSize: 10 })
      .then((res) => {
        if (cancelled) return;
        const defaultItem = res.items.find((i) => i.shortCode === "qr-general") ?? res.items[0] ?? null;
        setGeneralQr(defaultItem);
        setTotalLinks(res.summary.totalLinks);
      })
      .catch(() => {
        // Non-blocking: tab riwayat tetap dapat menampilkan error jika perlu
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  function handleSummaryChange(summary: QrLinkSummaryKpi) {
    setTotalLinks(summary.totalLinks);
  }

  return (
    <div className="space-y-5">
      {/* Header Korporat + Sub-Tab Switcher */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs md:flex-row md:items-center md:p-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-[var(--c-lrs-blue)] uppercase">
            MOD-05 • Distribusi & Pelacakan Zero-Login
          </p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            Generator QR Code &amp; Tautan Proyek
          </h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 sm:text-sm">
            Buat tautan pendek &amp; Kartu QR Code PNG siap cetak {COMPANY_NAME}, atur mode kategori terkunci/terbuka,
            masa berlaku WIB, dan pantau rasio konversi kunjungan klien.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Navigasi QR Code"
          className="inline-flex max-w-full overflow-x-auto rounded-2xl border border-slate-200 bg-slate-100 p-1"
        >
          <button
            type="button"
            role="tab"
            id="tab-qr-generator"
            aria-selected={activeTab === "generator"}
            aria-controls="panel-qr-generator"
            onClick={() => setActiveTab("generator")}
            className={[
              "rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap transition-all",
              activeTab === "generator"
                ? "bg-[var(--c-lrs-blue)] text-white shadow-2xs"
                : "text-slate-600 hover:bg-white/70 hover:text-slate-900",
            ].join(" ")}
          >
            Buat QR &amp; Tautan
          </button>

          <button
            type="button"
            role="tab"
            id="tab-qr-history"
            aria-selected={activeTab === "history"}
            aria-controls="panel-qr-history"
            onClick={() => setActiveTab("history")}
            className={[
              "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap transition-all",
              activeTab === "history"
                ? "bg-[var(--c-lrs-blue)] text-white shadow-2xs"
                : "text-slate-600 hover:bg-white/70 hover:text-slate-900",
            ].join(" ")}
          >
            <span>Riwayat &amp; Monitoring QR</span>
            {totalLinks !== null && (
              <span
                className={[
                  "rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums",
                  activeTab === "history" ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700",
                ].join(" ")}
              >
                {totalLinks}
              </span>
            )}
          </button>
        </div>
      </section>

      {activeTab === "generator" ? (
        <div id="panel-qr-generator" role="tabpanel" aria-labelledby="tab-qr-generator">
          <QrGeneratorTab
            generalQr={generalQr}
            onCreated={() => setReloadKey((n) => n + 1)}
          />
        </div>
      ) : (
        <div id="panel-qr-history" role="tabpanel" aria-labelledby="tab-qr-history">
          <QrHistoryTab reloadKey={reloadKey} onSummaryChange={handleSummaryChange} />
        </div>
      )}
    </div>
  );
}
