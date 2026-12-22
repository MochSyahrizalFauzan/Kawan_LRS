"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { COMPANY_NAME } from "@kawan-lrs/shared";
import { getPublicPortalCopy } from "./i18n";
import { LanguageFlagSwitcher } from "./LanguageFlagSwitcher";
import { usePublicPortal } from "./PublicPortalContext";

export function PublicHeader() {
  const pathname = usePathname();
  const { lang, setLang, buildPublicHref } = usePublicPortal();
  const copy = getPublicPortalCopy(lang);
  const isEn = lang === "en";

  const isGateway = pathname === "/";
  const isComplaint = pathname.startsWith("/keluhan");

  /* Mode 1: Gateway Header (Identik clients/gateway.blade.php) */
  if (isGateway) {
    return (
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 shadow-xs backdrop-blur-md">
        <div className="h-1 w-full bg-gradient-to-r from-[#1E3A8A] via-sky-500 to-[#DC2626]" aria-hidden="true" />

        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href={buildPublicHref("/")}
            className="group flex min-w-0 items-center gap-3 focus:outline-none"
          >
            <div className="flex h-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 shadow-2xs transition-colors group-hover:border-blue-200 sm:h-11 sm:px-3">
              <Image
                src="/images/logo.png"
                alt={`Logo ${COMPANY_NAME}`}
                width={108}
                height={40}
                priority
                className="h-7 w-auto object-contain sm:h-8"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-black tracking-tight text-[#1E3A8A] sm:text-base">
                  {COMPANY_NAME}
                </span>
              </div>
              <p className="hidden truncate text-[11px] font-semibold text-slate-500 sm:block">
                {copy.headerSubtitle}
              </p>
            </div>
          </Link>

          <nav
            aria-label={isEn ? "Language switcher" : "Pemilih bahasa"}
            className="inline-flex shrink-0 items-center rounded-full border border-slate-200/90 bg-slate-100 p-1 shadow-inner"
          >
            <button
              type="button"
              onClick={() => setLang("id")}
              aria-pressed={lang === "id"}
              className={[
                "cursor-pointer rounded-full px-3 py-1.5 text-xs font-extrabold tracking-wide transition-all",
                lang === "id"
                  ? "bg-[#1E3A8A] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900",
              ].join(" ")}
            >
              ID
            </button>
            <button
              type="button"
              onClick={() => setLang("en")}
              aria-pressed={lang === "en"}
              className={[
                "cursor-pointer rounded-full px-3 py-1.5 text-xs font-extrabold tracking-wide transition-all",
                lang === "en"
                  ? "bg-[#1E3A8A] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900",
              ].join(" ")}
            >
              EN
            </button>
          </nav>
        </div>
      </header>
    );
  }

  /* Mode 2: Portal Survei / Keluhan / QR Header (Identik clients/form.blade.php & clients/complaint.blade.php) */
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/95 shadow-xs backdrop-blur-md">
      <div className="h-1 w-full bg-gradient-to-r from-[#003B73] via-sky-500 to-[#D32F2F]" aria-hidden="true" />

      <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 md:px-6 md:py-4">
        <Link
          href={buildPublicHref("/")}
          className="group flex min-w-0 items-center gap-3 focus:outline-none"
        >
          <div className="flex h-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-2.5 shadow-xs transition-colors group-hover:border-blue-200 md:h-11">
            <Image
              src="/images/logo.png"
              alt={`Logo ${COMPANY_NAME}`}
              width={108}
              height={40}
              priority
              className="h-7 w-auto object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-black tracking-tight text-[#003B73] md:text-base">
                {COMPANY_NAME}
              </span>
              {isComplaint ? (
                <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-rose-700 uppercase">
                  {isEn ? "CLIENT COMPLAINT PORTAL" : "PUSAT KELUHAN KLIEN"}
                </span>
              ) : (
                <span className="rounded-md border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-[#003B73] uppercase">
                  {isEn ? "Client Portal" : "Portal Klien"}
                </span>
              )}
            </div>
            <div className="hidden truncate text-[11px] font-semibold text-slate-400 sm:block">
              {isComplaint
                ? isEn
                  ? "Service & Project Issue Reporting Channel"
                  : "Pelaporan Kendala Layanan & Proyek PT Len Railway Systems"
                : isEn
                  ? "Satisfaction Survey, Feedback & Issue Reporting"
                  : "Survei Kepuasan, Masukan & Pelaporan Kendala"}
            </div>
          </div>
        </Link>

        <div className="flex w-full shrink-0 flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <Link
            href={buildPublicHref("/")}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition-all hover:bg-slate-200/80"
          >
            <span>{isEn ? "← Back" : "← Kembali"}</span>
          </Link>

          <LanguageFlagSwitcher lang={lang} onChange={setLang} />
        </div>
      </div>
    </header>
  );
}
