"use client";

import Image from "next/image";
import Link from "next/link";
import { COMPANY_NAME } from "@kawan-lrs/shared";
import { getPublicPortalCopy } from "./i18n";
import { usePublicPortal } from "./PublicPortalContext";

export function PublicHeader() {
  const { lang, setLang, buildPublicHref } = usePublicPortal();
  const copy = getPublicPortalCopy(lang);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95 shadow-2xs backdrop-blur-md">
      <div className="kawan-light-rail w-full" aria-hidden="true" />

      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href={buildPublicHref("/")} className="group flex min-w-0 items-center gap-3">
          <div className="flex h-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-2 shadow-2xs transition-colors group-hover:border-blue-200">
            <Image
              src="/images/logo.png"
              alt={COMPANY_NAME}
              width={96}
              height={40}
              priority
              className="h-7 w-auto object-contain"
            />
          </div>
          <div className="min-w-0">
            <span className="block truncate text-sm font-black tracking-tight text-[var(--c-lrs-blue)] sm:text-base">
              {COMPANY_NAME}
            </span>
            <span className="hidden truncate text-[11px] font-semibold text-slate-500 sm:block">
              {copy.headerSubtitle}
            </span>
          </div>
        </Link>

        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
          <nav
            aria-label={lang === "en" ? "Language switcher" : "Pemilih bahasa"}
            className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 p-0.5 shadow-inner"
          >
            <button
              type="button"
              onClick={() => setLang("id")}
              aria-pressed={lang === "id"}
              className={[
                "rounded-full px-2.5 py-1 text-xs font-extrabold transition-all",
                lang === "id"
                  ? "bg-[var(--c-lrs-blue)] text-white shadow-2xs"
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
                "rounded-full px-2.5 py-1 text-xs font-extrabold transition-all",
                lang === "en"
                  ? "bg-[var(--c-lrs-blue)] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900",
              ].join(" ")}
            >
              EN
            </button>
          </nav>

          <Link
            href="/admin/login"
            className="hidden rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition-colors hover:border-blue-200 hover:text-[var(--c-lrs-blue)] sm:inline-flex"
          >
            {copy.internalPortal}
          </Link>
        </div>
      </div>
    </header>
  );
}
