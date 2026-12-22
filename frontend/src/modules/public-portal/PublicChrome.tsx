"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { COMPANY_NAME, SMAP_ISO_37001_URL } from "@kawan-lrs/shared";
import { KawanAmbientBg } from "@/components/kawan-ambient-bg";
import { PublicCorporateFooter } from "./PublicCorporateFooter";
import { PublicHeader } from "./PublicHeader";
import { usePublicPortal } from "./PublicPortalContext";

export function PublicChrome({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const { lang } = usePublicPortal();
  const isEn = lang === "en";
  const isGateway = pathname === "/";
  const currentYear = new Date().getFullYear();

  /* Tata Letak 1: Gateway (/) — Full-bleed PCB circuit di dalam <main> & footer ringkas kiosk-ready */
  if (isGateway) {
    return (
      <div className="relative flex min-h-dvh w-full flex-col justify-between overflow-x-clip bg-slate-50/90 text-slate-800 antialiased">
        <PublicHeader />

        <main className="relative flex flex-1 items-center overflow-hidden px-4 py-7 sm:px-6 sm:py-10 lg:px-8 lg:py-12">
          <KawanAmbientBg />
          <div className="relative z-10 mx-auto w-full max-w-7xl">{children}</div>
        </main>

        <footer className="relative z-10 border-t border-slate-200/80 bg-white/90 px-4 py-3.5 backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 text-xs text-slate-500 sm:flex-row">
            <p className="text-center font-semibold sm:text-left">
              © {currentYear} {COMPANY_NAME} · <span className="font-bold text-[#1E3A8A]">KAWAN LRS</span>
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-400 sm:justify-end">
              <span className="hidden md:inline">
                {isEn
                  ? "Integrated Customer Satisfaction & Complaint Portal"
                  : "Gerbang Terpadu Survei Kepuasan & Pengaduan Pelanggan"}
              </span>
              <span className="hidden text-slate-300 md:inline">·</span>
              <a
                href={SMAP_ISO_37001_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-slate-500 transition-colors hover:text-[#1E3A8A]"
              >
                SMAP ISO 37001 ↗
              </a>
              <span className="text-slate-300">·</span>
              <Link href="/admin/login" className="font-semibold text-slate-500 transition-colors hover:text-[#1E3A8A]">
                {isEn ? "Internal Portal" : "Portal Internal"}
              </Link>
            </div>
          </div>
        </footer>
      </div>
    );
  }

  /* Tata Letak 2: Portal Survei (/survei), Keluhan (/keluhan), QR (/q/[code]) — Fixed PCB bg + Navy Footer */
  return (
    <div className="relative flex min-h-dvh w-full flex-col overflow-x-clip bg-transparent text-slate-800 antialiased">
      <KawanAmbientBg fixed />
      <PublicHeader />

      <main className="relative z-10 min-w-0 flex-1 bg-transparent px-4 pt-5 pb-10 sm:px-6 md:pt-8 md:pb-14 lg:px-8">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>

      <PublicCorporateFooter lang={lang} />
    </div>
  );
}
