"use client";

import Image from "next/image";
import Link from "next/link";
import { COMPANY_NAME, SMAP_ISO_37001_URL, type Language } from "@kawan-lrs/shared";

export interface PublicCorporateFooterProps {
  readonly lang: Language;
}

/**
 * Footer Korporat Navy 3-Kolom PT Len Railway Systems + Sertifikasi SMK3 & BSI.
 * Porting dari legacy-laravel/prototype_survey_LRS/resources/views/clients/components/footer.blade.php
 */
export function PublicCorporateFooter({ lang }: PublicCorporateFooterProps) {
  const isEn = lang === "en";
  const currentYear = new Date().getFullYear();

  return (
    <footer
      className="relative z-10 mt-auto w-full border-t border-white/10 bg-gradient-to-b from-[#1a336e] to-[#11234d] text-white"
      role="contentinfo"
    >
      {/* Garis Aksen Tri-Warna Korporat */}
      <div className="h-1 w-full bg-gradient-to-r from-[#003B73] via-sky-400 to-[#D32F2F]" aria-hidden="true" />

      <div className="mx-auto max-w-7xl px-4 pt-12 pb-10 sm:px-6 lg:px-8">
        {/* Grid 3 Kolom Utama */}
        <div className="mb-10 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3 lg:gap-10">
          {/* Kolom 1: Our Address */}
          <div className="space-y-4">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold tracking-wider text-white uppercase">
                Our Address
              </h3>
              <div className="mt-2 mb-3 h-0.5 w-12 rounded-full bg-amber-400" />
            </div>

            <div className="text-sm font-bold tracking-tight text-white">{COMPANY_NAME}</div>

            <address className="space-y-3 text-xs text-slate-300 not-italic sm:text-sm">
              <div className="flex items-start gap-3">
                <svg
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                </svg>
                <span className="leading-relaxed">
                  Grha Giri Suseno (Ged. T) Len Business Park, Jl. Soekarno Hatta No. 442, Bandung 40254 – Indonesia
                </span>
              </div>

              <div className="flex items-center gap-3">
                <svg
                  className="h-4 w-4 shrink-0 text-amber-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
                  />
                </svg>
                <a href="tel:+62225231685" className="transition-colors duration-200 hover:text-amber-300">
                  +62-22-5231685
                </a>
              </div>

              <div className="flex items-center gap-3">
                <svg
                  className="h-4 w-4 shrink-0 text-amber-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                  />
                </svg>
                <a href="mailto:info@lrs.co.id" className="transition-colors duration-200 hover:text-amber-300">
                  info@lrs.co.id
                </a>
              </div>
            </address>
          </div>

          {/* Kolom 2: Social Media */}
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-bold tracking-wider text-white uppercase">Social Media</h3>
              <div className="mt-2 mb-3 h-0.5 w-12 rounded-full bg-amber-400" />
            </div>

            <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
              {isEn
                ? "Connect with our official channels for innovation updates and national railway system reliability."
                : "Terhubung dengan kanal resmi kami untuk informasi inovasi dan keandalan sistem perkeretaapian nasional."}
            </p>

            <nav aria-label="Social Media Links">
              <ul className="flex items-center gap-3 pt-1">
                <li>
                  <a
                    href="https://www.tiktok.com/@lenrailwaysystems"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="TikTok PT Len Railway Systems"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/10 text-white/90 shadow-sm transition-all duration-300 ease-in-out hover:-translate-y-0.5 hover:bg-white hover:text-[#1a336e]"
                  >
                    <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.83 4.46 6.3 6.3 0 0 0 1.87-4.47V8.62a8.27 8.27 0 0 0 4.89 1.58V6.75a4.85 4.85 0 0 1-1-.06Z" />
                    </svg>
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.instagram.com/lenrailwaysystems"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Instagram PT Len Railway Systems"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/10 text-white/90 shadow-sm transition-all duration-300 ease-in-out hover:-translate-y-0.5 hover:bg-white hover:text-[#1a336e]"
                  >
                    <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                    </svg>
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.youtube.com/@lenrailwaysystems"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="YouTube PT Len Railway Systems"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/10 text-white/90 shadow-sm transition-all duration-300 ease-in-out hover:-translate-y-0.5 hover:bg-white hover:text-[#1a336e]"
                  >
                    <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                    </svg>
                  </a>
                </li>
              </ul>
            </nav>
          </div>

          {/* Kolom 3: Whistleblowing System */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-5 shadow-sm backdrop-blur-sm transition-all duration-300 hover:border-white/20 sm:p-6">
            <div className="mb-2 flex items-center gap-2">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-400" aria-hidden="true" />
              <h3 className="text-base font-bold tracking-wide text-white">Whistleblowing System</h3>
            </div>

            <p className="mb-3 text-xs leading-relaxed text-slate-300">
              {isEn
                ? "Independent whistleblowing channel to safely and confidentially report suspected integrity, business ethics, or governance violations."
                : "Saluran pengaduan independen untuk melaporkan dugaan pelanggaran integritas, etika bisnis, dan tata kelola secara aman dan rahasia."}
            </p>

            <div className="mb-4 flex items-center gap-2 text-xs text-slate-200 sm:text-sm">
              <span className="font-bold text-amber-400">Email:</span>
              <a
                href="mailto:wbs@lrs.co.id"
                className="font-semibold text-white underline underline-offset-2 transition-colors duration-200 hover:text-amber-300"
              >
                wbs@lrs.co.id
              </a>
            </div>

            <a
              href="mailto:wbs@lrs.co.id?subject=Laporan%20Whistleblowing%20System%20PT%20Len%20Railway%20Systems"
              className="group inline-flex w-full items-center justify-between rounded-xl bg-gradient-to-r from-amber-500 via-amber-600 to-orange-600 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-amber-900/20 transition-all duration-300 ease-in-out hover:from-amber-400 hover:to-orange-500 hover:shadow-lg sm:text-sm"
            ></a>
            <span>{isEn ? "Report a Violation" : "Laporkan Pelanggaran (Report)"}
              <svg
                className="h-4 w-4 transition-transform duration-300 ease-in-out group-hover:translate-x-1"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </span>
          </div>
        </div>

        {/* Baris Sertifikasi Perusahaan */}
        <div className="border-t border-white/10 pt-6 pb-2">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <a
              href={SMAP_ISO_37001_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-center text-xs font-semibold tracking-wider text-slate-300 uppercase transition-colors hover:text-amber-300 sm:text-left"
            >
              SMAP ISO 37001 • {isEn ? "Integrity Commitment" : "Komitmen Integritas"} ↗
            </a>

            <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-end sm:gap-4">
              <Image
                src="/certifications/smk3.png"
                alt="Sertifikasi SMK3"
                width={120}
                height={80}
                className="h-16 w-auto object-contain brightness-100 transition-all duration-300 hover:brightness-110 sm:h-20"
              />
              <Image
                src="/certifications/bsi-certifications.png"
                alt="Sertifikasi BSI"
                width={260}
                height={80}
                className="h-16 w-auto object-contain brightness-100 transition-all duration-300 hover:brightness-110 sm:h-20"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Copyright Bar */}
      <div className="border-t border-white/10 bg-[#0c1a3a] px-4 py-4 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 text-xs text-slate-400 sm:flex-row">
          <p className="text-center sm:text-left">
            Copyright © {currentYear} {COMPANY_NAME}. All Rights Reserved.
          </p>
          <nav aria-label="Footer Legal Links" className="flex items-center gap-4">
            <Link href="/admin" className="text-xs font-semibold tracking-wider text-slate-300 transition-colors hover:text-amber-300 sm:text-left">
              {isEn ? "Privacy Policy" : "Kebijakan Privasi"}
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
