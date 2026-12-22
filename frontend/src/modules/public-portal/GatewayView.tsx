"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { PublicContextResponse } from "@kawan-lrs/shared";
import { fetchPublicContext } from "./api";
import { getPublicPortalCopy } from "./i18n";
import { usePublicPortal } from "./PublicPortalContext";

export function GatewayView() {
  const { lang, qrCode, lockedCategoryParam, buildPublicHref } = usePublicPortal();
  const copy = getPublicPortalCopy(lang);
  const isEn = lang === "en";

  const [ctx, setCtx] = useState<PublicContextResponse | null>(null);
  const [loadingCtx, setLoadingCtx] = useState(Boolean(qrCode));

  useEffect(() => {
    if (!qrCode) return;
    let cancelled = false;
    fetchPublicContext(qrCode)
      .then((data) => {
        if (!cancelled) setCtx(data);
      })
      .catch(() => {
        // Non-blocking: pengguna tetap bisa mengakses portal umum
      })
      .finally(() => {
        if (!cancelled) setLoadingCtx(false);
      });

    return () => {
      cancelled = true;
    };
  }, [qrCode]);

  const qrContext = ctx?.qrContext ?? null;
  const qrError = ctx?.qrError ?? null;
  const effectiveLockedCat =
    qrContext?.categoryMode === "LOCKED" ? qrContext.lockedCategory : lockedCategoryParam;

  const surveyHref = buildPublicHref(
    "/survei",
    effectiveLockedCat ? { kategori: effectiveLockedCat } : undefined,
  );
  const complaintHref = buildPublicHref("/keluhan");

  return (
    <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
      {/* Kolom Kiri (Above the fold di mobile & kiosk): Identitas KAWAN LRS & 2 CTA Utama */}
      <div className="order-1 space-y-5 sm:space-y-6 lg:col-span-6">
        {/* Banner Peringatan jika ?qr= tidak valid / kedaluwarsa / dicabut */}
        {qrError && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50/95 p-4 text-sm text-rose-900 shadow-xs backdrop-blur-xs"
          >
            <p className="font-extrabold">
              {isEn ? "QR Link Notice" : "Pemberitahuan Tautan QR"} ({qrError.code})
            </p>
            <p className="mt-1 text-xs leading-relaxed text-rose-800">{qrError.message}</p>
            <p className="mt-1 text-xs text-rose-700">
              {isEn
                ? "You can still proceed via the general portal services below."
                : "Anda tetap dapat melanjutkan melalui layanan portal umum di bawah ini."}
            </p>
          </div>
        )}

        {/* Banner Konteks QR Proyek Aktif (Read-Only) */}
        {!loadingCtx && qrContext && (
          <section className="rounded-2xl border border-blue-200/90 bg-white/90 p-4 shadow-xs backdrop-blur-xs sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#1E3A8A] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                {qrContext.qrCodeLabel}
              </span>
              <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[#1E3A8A]">
                {copy.qrActiveBadge}
              </span>
            </div>
            <h2 className="mt-2 text-sm font-extrabold text-slate-900 sm:text-base">
              {qrContext.project ? qrContext.project.name : qrContext.title}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {qrContext.categoryMode === "LOCKED" && qrContext.lockedCategory
                ? copy.qrLockedNote(qrContext.lockedCategory)
                : copy.qrOpenNote}
            </p>
          </section>
        )}

        {/* Judul & Deskripsi Gateway */}
        <div className="space-y-3">
          <h1 className="text-3xl leading-[1.12] font-black tracking-tight text-slate-900 sm:text-4xl xl:text-5xl">
            KAWAN LRS
          </h1>
          <p className="text-sm leading-[1.2] font-black tracking-tight text-slate-600 sm:text-base">
            {copy.gatewayTagline}
          </p>
          <p className="max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
            {copy.gatewayDescription}
          </p>
        </div>

        {/* 2 Tombol CTA Utama Ramah Sentuh (Tinggi Min 70px, Jarak 16px / gap-4) */}
        <div className="flex max-w-xl flex-col gap-4 pt-1">
          {/* CTA 1: Survei Kepuasan (#1E3A8A) */}
          <Link
            href={surveyHref}
            className="group flex min-h-[70px] w-full items-center justify-between gap-4 rounded-2xl border border-blue-800 bg-[#1E3A8A] px-5 py-4 text-white shadow-lg shadow-blue-900/20 transition-all hover:bg-blue-950 hover:shadow-xl hover:shadow-blue-900/25 active:scale-[0.98] sm:px-6 md:py-5"
          >
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15">
                <svg
                  className="h-7 w-7 text-white"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M8.5 14.25A4.25 4.25 0 0012 16a4.25 4.25 0 003.5-1.75"
                  />
                  <circle cx="9" cy="9.5" r="0.75" fill="currentColor" stroke="none" />
                  <circle cx="15" cy="9.5" r="0.75" fill="currentColor" stroke="none" />
                </svg>
              </div>
              <div className="min-w-0 text-left">
                <span className="block text-base leading-snug font-extrabold tracking-tight sm:text-lg">
                  {copy.surveyCtaTitle}
                </span>
                <span className="mt-0.5 block text-xs font-medium text-blue-100/90 sm:text-sm">
                  {copy.surveyCtaDesc}
                </span>
              </div>
            </div>
            <svg
              className="h-6 w-6 shrink-0 text-blue-100 transition-transform group-hover:translate-x-1.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
            </svg>
          </Link>

          {/* CTA 2: Keluhan / Pengaduan (#DC2626) */}
          <Link
            href={complaintHref}
            className="group flex min-h-[70px] w-full items-center justify-between gap-4 rounded-2xl border border-red-500/80 bg-[#DC2626] px-5 py-4 text-white shadow-lg shadow-red-600/20 transition-all hover:bg-red-700 hover:shadow-xl hover:shadow-red-700/25 active:scale-[0.98] sm:px-6 md:py-5"
          >
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15">
                <svg
                  className="h-7 w-7 text-white"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4.5m0 3.25h.01" />
                </svg>
              </div>
              <div className="min-w-0 text-left">
                <span className="block text-base leading-snug font-extrabold tracking-tight sm:text-lg">
                  {copy.complaintCtaTitle}
                </span>
                <span className="mt-0.5 block text-xs font-medium text-red-50/90 sm:text-sm">
                  {copy.complaintCtaDesc}
                </span>
              </div>
            </div>
            <svg
              className="h-6 w-6 shrink-0 text-red-100 transition-transform group-hover:translate-x-1.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
            </svg>
          </Link>
        </div>
      </div>

      {/* Kolom Kanan sengaja dibiarkan lega untuk memperlihatkan ilustrasi sirkuit PCB KAWAN LRS */}
    </div>
  );
}
