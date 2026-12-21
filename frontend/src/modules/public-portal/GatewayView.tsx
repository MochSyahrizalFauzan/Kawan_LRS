"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { COMPANY_NAME, SMAP_ISO_37001_URL, type PublicContextResponse } from "@kawan-lrs/shared";
import { fetchPublicContext } from "./api";
import { getPublicPortalCopy } from "./i18n";
import { usePublicPortal } from "./PublicPortalContext";

export function GatewayView() {
  const { lang, qrCode, lockedCategoryParam, buildPublicHref } = usePublicPortal();
  const copy = getPublicPortalCopy(lang);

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
  const effectiveLockedCat = qrContext?.categoryMode === "LOCKED"
    ? qrContext.lockedCategory
    : lockedCategoryParam;

  const surveyHref = buildPublicHref(
    "/survei",
    effectiveLockedCat ? { kategori: effectiveLockedCat } : undefined,
  );
  const complaintHref = buildPublicHref("/keluhan");
  const smapUrl = ctx?.smapUrl ?? SMAP_ISO_37001_URL;

  return (
    <div className="space-y-8">
      {/* Banner Peringatan jika ?qr= tidak valid / kedaluwarsa / dicabut */}
      {qrError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50/90 p-4 text-sm text-rose-900 shadow-2xs"
        >
          <p className="font-extrabold">
            {lang === "en" ? "QR Link Notice" : "Pemberitahuan Tautan QR"} ({qrError.code})
          </p>
          <p className="mt-1 text-xs leading-relaxed text-rose-800">{qrError.message}</p>
          <p className="mt-1 text-xs text-rose-700">
            {lang === "en"
              ? "You can still proceed via the general portal services below."
              : "Anda tetap dapat melanjutkan melalui layanan portal umum di bawah ini."}
          </p>
        </div>
      )}

      {/* Banner Konteks QR Proyek Aktif (Read-Only) */}
      {!loadingCtx && qrContext && (
        <section className="rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50/90 via-white to-sky-50/70 p-4 shadow-2xs sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[var(--c-lrs-blue)] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
              {qrContext.qrCodeLabel}
            </span>
            <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[var(--c-lrs-blue)]">
              {copy.qrActiveBadge}
            </span>
          </div>
          <h2 className="mt-2 text-base font-extrabold text-slate-900">
            {qrContext.project ? qrContext.project.name : qrContext.title}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            {qrContext.categoryMode === "LOCKED" && qrContext.lockedCategory
              ? copy.qrLockedNote(qrContext.lockedCategory)
              : copy.qrOpenNote}
          </p>
        </section>
      )}

      {/* Hero Decision Gateway 2 Kolom Responsif */}
      <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="space-y-2.5">
            <p className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50/80 px-3 py-1 text-xs font-extrabold tracking-wide text-[var(--c-lrs-blue)] uppercase">
              Zero-Login Client Portal • FRM-QOP-06-02
            </p>
            <h1 className="text-3xl font-black tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
              KAWAN LRS
            </h1>
            <p className="text-sm font-bold text-slate-600 sm:text-base">{copy.gatewayTagline}</p>
            <p className="max-w-xl text-sm leading-relaxed text-slate-600">{copy.gatewayDescription}</p>
          </div>

          {/* 2 Kartu CTA Utama Ramah Sentuh */}
          <div className="flex max-w-xl flex-col gap-4">
            <Link
              href={surveyHref}
              className="group flex min-h-[78px] w-full items-center justify-between gap-4 rounded-2xl border border-[#002B54] bg-[var(--c-lrs-blue)] px-5 py-4 text-white shadow-md shadow-blue-900/15 transition-all hover:bg-[var(--c-lrs-blue-dark)] hover:shadow-lg"
            >
              <div className="flex min-w-0 items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15">
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.5 14.25A4.25 4.25 0 0012 16a4.25 4.25 0 003.5-1.75" />
                    <circle cx="9" cy="9.5" r="0.8" fill="currentColor" stroke="none" />
                    <circle cx="15" cy="9.5" r="0.8" fill="currentColor" stroke="none" />
                  </svg>
                </div>
                <div className="min-w-0 text-left">
                  <span className="block text-base font-extrabold tracking-tight sm:text-lg">
                    {copy.surveyCtaTitle}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-blue-100/95">
                    {copy.surveyCtaDesc}
                  </span>
                </div>
              </div>
              <span
                aria-hidden="true"
                className="shrink-0 text-xl font-bold text-blue-100 transition-transform group-hover:translate-x-1"
              >
                →
              </span>
            </Link>

            <Link
              href={complaintHref}
              className="group flex min-h-[78px] w-full items-center justify-between gap-4 rounded-2xl border border-red-600 bg-[var(--c-lrs-red)] px-5 py-4 text-white shadow-md shadow-red-700/15 transition-all hover:bg-red-700 hover:shadow-lg"
            >
              <div className="flex min-w-0 items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15">
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4.5m0 3.25h.01" />
                  </svg>
                </div>
                <div className="min-w-0 text-left">
                  <span className="block text-base font-extrabold tracking-tight sm:text-lg">
                    {copy.complaintCtaTitle}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-red-50/95">
                    {copy.complaintCtaDesc}
                  </span>
                </div>
              </div>
              <span
                aria-hidden="true"
                className="shrink-0 text-xl font-bold text-red-100 transition-transform group-hover:translate-x-1"
              >
                →
              </span>
            </Link>
          </div>
        </div>

        {/* Kolom Kanan: Kartu Identitas Mutu & Sertifikasi PT Len Railway Systems */}
        <div className="space-y-4 lg:col-span-5">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <p className="text-[11px] font-extrabold tracking-wider text-[var(--c-lrs-blue)] uppercase">
                  {COMPANY_NAME}
                </p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">
                  {lang === "en" ? "Quality & Integrity Standards" : "Standar Mutu & Integritas"}
                </p>
              </div>
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
                ISO 9001 • 37001
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                <span className="block font-mono text-lg font-black text-[var(--c-lrs-blue)]">21</span>
                <span className="text-slate-600">
                  {lang === "en" ? "QOP-06-02 Indicators" : "Indikator QOP-06-02"}
                </span>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                <span className="block font-mono text-lg font-black text-[var(--c-lrs-red)]">
                  {lang === "en" ? "48 Hours" : "48 Jam"}
                </span>
                <span className="text-slate-600">
                  {lang === "en" ? "Complaint SLA Target" : "Target SLA Keluhan"}
                </span>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-center gap-4 rounded-xl border border-[#002B54] bg-[var(--c-lrs-blue)] p-3.5 shadow-2xs">
              <Image
                src="/certifications/bsi-certifications.png"
                alt="BSI ISO Certifications"
                width={140}
                height={42}
                className="h-9 w-auto object-contain"
              />
              <Image
                src="/certifications/smk3.png"
                alt="SMK3 Certification"
                width={64}
                height={42}
                className="h-9 w-auto object-contain"
              />
            </div>

            <a
              href={smapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/60 p-3.5 transition-colors hover:border-[var(--c-lrs-blue)] hover:bg-blue-50"
            >
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[var(--c-lrs-blue)]">{copy.smapTitle}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{copy.smapSubtitle}</p>
              </div>
              <span className="shrink-0 rounded-lg bg-[var(--c-lrs-blue)] px-2.5 py-1.5 text-[11px] font-bold text-white">
                {copy.smapCta} ↗
              </span>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
