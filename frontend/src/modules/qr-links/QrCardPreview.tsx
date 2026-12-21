"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { COMPANY_NAME, type QrLinkListItem, type QrLockedCategory } from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import { downloadQrCardPng, fetchQrSvg } from "./api";

const CATEGORY_LABELS: Record<QrLockedCategory, string> = {
  A: "Kategori A • Layanan & Dukungan",
  B: "Kategori B • Pelaksanaan Proyek",
  C: "Kategori C • Masa Pemeliharaan",
};

export interface QrCardPreviewProps {
  readonly qrLink: QrLinkListItem | null;
  readonly draftTitle?: string;
  readonly draftProjectName?: string | null;
  readonly draftProjectCode?: string | null;
  readonly draftCategoryMode?: "LOCKED" | "OPEN";
  readonly draftLockedCategory?: QrLockedCategory | null;
  readonly draftExpiryLabel?: string;
}

export function QrCardPreview({
  qrLink,
  draftTitle,
  draftProjectName,
  draftProjectCode,
  draftCategoryMode = "OPEN",
  draftLockedCategory = null,
  draftExpiryLabel = "Berlaku 7 Hari (WIB)",
}: QrCardPreviewProps) {
  const { hasPermission } = useAdminAuth();
  const canDownload = hasPermission("qr.download");

  const [svgState, setSvgState] = useState<{ qrId: string; url: string } | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const activeId = qrLink?.id;
    if (!activeId) return;

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    fetchQrSvg(activeId)
      .then((svgMarkup) => {
        if (cancelled) return;
        const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
        createdObjectUrl = URL.createObjectURL(blob);
        setSvgState({ qrId: activeId, url: createdObjectUrl });
        setErrorMsg(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSvgState(null);
        setErrorMsg(error instanceof ApiError ? error.message : "Gagal memuat pratinjau QR SVG.");
      });

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [qrLink?.id]);

  const svgDataUrl = qrLink && svgState?.qrId === qrLink.id ? svgState.url : null;
  const svgLoading = Boolean(qrLink && !svgDataUrl && !errorMsg);

  const isGeneral = qrLink ? qrLink.type === "GENERAL" : false;
  const headline = qrLink
    ? isGeneral
      ? qrLink.title
      : (qrLink.project?.name ?? qrLink.title)
    : draftProjectName || draftTitle || "Pilih Proyek untuk Pratinjau Kartu";

  const subline = qrLink
    ? isGeneral
      ? "Pengisian Mandiri • Non-Kontrak"
      : [qrLink.project?.code, qrLink.project?.clientName].filter(Boolean).join(" • ")
    : draftProjectCode || "Siap dicetak setelah diaktifkan";

  const modeBadge = qrLink
    ? qrLink.categoryMode === "LOCKED" && qrLink.lockedCategory
      ? CATEGORY_LABELS[qrLink.lockedCategory]
      : "Semua Kategori (Klien Bebas Pilih)"
    : draftCategoryMode === "LOCKED" && draftLockedCategory
      ? CATEGORY_LABELS[draftLockedCategory]
      : "Semua Kategori (Klien Bebas Pilih)";

  const expiryText = qrLink
    ? qrLink.expiresAtWib
      ? `Berlaku s.d. ${qrLink.expiresAtWib}`
      : "Berlaku Permanen (WIB)"
    : draftExpiryLabel;

  async function handleCopy() {
    if (!qrLink) return;
    try {
      await navigator.clipboard.writeText(qrLink.shortUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg("Gagal menyalin tautan ke clipboard.");
    }
  }

  async function handleDownloadPng() {
    if (!qrLink) return;
    setDownloading(true);
    setErrorMsg(null);
    try {
      await downloadQrCardPng(qrLink.id, qrLink.shortCode);
    } catch (error) {
      setErrorMsg(error instanceof ApiError ? error.message : "Gagal mengunduh Kartu QR PNG.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-col items-center space-y-3">
      {/* Kartu Cetak Fisik Korporat PT Len Railway Systems */}
      <div className="relative w-full max-w-[360px] overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-[0_8px_30px_rgba(15,23,42,0.08)]">
        <div
          className={[
            "absolute top-0 right-0 left-0 h-1.5 bg-gradient-to-r",
            isGeneral
              ? "from-[#003B73] via-[#0284c7] to-[#0d9488]"
              : "from-[#003B73] via-sky-500 to-[#D32F2F]",
          ].join(" ")}
          aria-hidden="true"
        />

        {/* Header Logo & Identitas Perusahaan */}
        <div className="flex flex-col items-center pt-2">
          <Image
            src="/images/logo.png"
            alt={COMPANY_NAME}
            width={110}
            height={48}
            className="mb-1.5 h-8 w-auto object-contain"
          />
          <span className="text-xs font-black tracking-tight text-[var(--c-lrs-blue)] uppercase">
            {COMPANY_NAME}
          </span>
          <span className="mt-0.5 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
            Survei Kepuasan Pelanggan
          </span>
        </div>

        {/* Kotak Nama Proyek / Umum */}
        <div
          className={[
            "mt-4 rounded-2xl border p-3",
            isGeneral ? "border-sky-200 bg-sky-50/70" : "border-slate-200/80 bg-slate-50/90",
          ].join(" ")}
        >
          <p className="line-clamp-2 text-xs font-extrabold text-slate-900">{headline}</p>
          {subline && <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">{subline}</p>}
        </div>

        {/* Wadah QR Vektor SVG */}
        <div
          className={[
            "mx-auto mt-4 flex h-52 w-52 items-center justify-center rounded-2xl border bg-white p-3 shadow-inner",
            isGeneral ? "border-dashed border-sky-300" : "border-slate-200",
          ].join(" ")}
        >
          {qrLink ? (
            svgLoading ? (
              <span className="text-xs text-slate-400">Merender QR...</span>
            ) : svgDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={svgDataUrl}
                alt={`Kode QR ${qrLink.qrCodeLabel}`}
                className="h-44 w-44 object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">QR tidak tersedia</span>
            )
          ) : (
            <div className="px-3 text-center text-[11px] leading-relaxed font-medium text-slate-400">
              Klik <strong>Buat &amp; Aktifkan QR</strong> untuk menghasilkan kode QR unik siap cetak.
            </div>
          )}
        </div>

        {/* Badge Mode Kategori & Masa Berlaku */}
        <div className="mt-4 space-y-1.5">
          <span
            className={[
              "inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold",
              isGeneral
                ? "border-teal-200 bg-teal-50 text-teal-800"
                : "border-blue-200 bg-blue-50 text-[var(--c-lrs-blue)]",
            ].join(" ")}
          >
            {modeBadge}
          </span>
          <p className="rounded-lg border border-slate-200/80 bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600">
            {qrLink ? `${qrLink.qrCodeLabel} • ${expiryText}` : expiryText}
          </p>
        </div>

        {/* Short URL */}
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-left">
          <span className="block text-[10px] font-bold tracking-wide text-slate-400 uppercase">
            Tautan Pendek Portal
          </span>
          <p className="mt-0.5 font-mono text-[11px] break-all text-slate-700">
            {qrLink ? qrLink.shortUrl : "/q/<kode-otomatis>"}
          </p>
        </div>
      </div>

      {errorMsg && (
        <p className="max-w-[360px] rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
          {errorMsg}
        </p>
      )}

      {/* Aksi Kartu QR Aktif */}
      {qrLink && (
        <div className="flex w-full max-w-[360px] flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            {copied ? "✓ Tersalin" : "Salin Tautan"}
          </button>

          {canDownload && (
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadPng}
              className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-60"
            >
              {downloading ? "Menyiapkan PNG..." : "Unduh Kartu QR (PNG)"}
            </button>
          )}

          {/* Gunakan <a> biasa (bukan Next <Link>) agar tidak memicu prefetch & false openCount */}
          <a
            href={`/q/${encodeURIComponent(qrLink.shortCode)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-[var(--c-lrs-blue)] hover:bg-blue-100"
          >
            Buka Pratinjau ↗
          </a>
        </div>
      )}
    </div>
  );
}
