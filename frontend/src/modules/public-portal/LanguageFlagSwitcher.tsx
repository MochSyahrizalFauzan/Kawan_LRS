"use client";

import type { Language } from "@kawan-lrs/shared";

export interface LanguageFlagSwitcherProps {
  readonly lang: Language;
  readonly onChange: (next: Language) => void;
}

/**
 * Tactile 3D Flag Language Switcher (ID | EN).
 * Porting visual dari legacy-laravel/prototype_survey_LRS/resources/views/clients/components/language-switcher.blade.php
 * menggunakan tombol tunggal `role="switch"` agar seluruh kapsul 78×36 responsif klik & ramah keyboard/AT.
 */
export function LanguageFlagSwitcher({ lang, onChange }: LanguageFlagSwitcherProps) {
  const isEn = lang === "en";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isEn}
      aria-label={isEn ? "Language: English. Click to switch to Indonesian" : "Bahasa: Indonesia. Klik untuk beralih ke Bahasa Inggris"}
      title={isEn ? "Switch Language (EN / ID)" : "Ubah Bahasa (ID / EN)"}
      onClick={() => onChange(isEn ? "id" : "en")}
      className="relative inline-flex h-9 w-[78px] shrink-0 cursor-pointer items-center rounded-full border border-slate-200/90 bg-slate-100 p-1 shadow-[inset_0_2px_5px_rgba(15,23,42,0.12)] transition-colors select-none hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#003B73] focus-visible:ring-offset-1"
    >
      {/* Sliding Circular 3D Flag Knob */}
      <span
        aria-hidden="true"
        className={[
          "pointer-events-none absolute top-1 left-1 z-10 h-7 w-7 overflow-hidden rounded-full shadow-[0_2px_6px_rgba(15,23,42,0.28),0_1px_2px_rgba(15,23,42,0.18)] ring-1 ring-slate-900/10 transition-transform duration-300 ease-out",
          isEn ? "translate-x-0" : "translate-x-10",
        ].join(" ")}
      >
        {isEn ? (
          /* Bendera Inggris (Union Jack) */
          <svg className="block h-full w-full" viewBox="0 0 60 60" aria-hidden="true">
            <rect width="60" height="60" fill="#012169" />
            <path d="M0,0 L60,60 M60,0 L0,60" stroke="#FFFFFF" strokeWidth="12" />
            <path d="M0,0 L60,60 M60,0 L0,60" stroke="#C8102E" strokeWidth="6" />
            <path d="M30,0 V60 M0,30 H60" stroke="#FFFFFF" strokeWidth="18" />
            <path d="M30,0 V60 M0,30 H60" stroke="#C8102E" strokeWidth="10" />
          </svg>
        ) : (
          /* Bendera Indonesia (Merah-Putih) */
          <svg className="block h-full w-full" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="16" y="0" fill="#DC2626" />
            <rect width="32" height="16" y="16" fill="#FFFFFF" />
          </svg>
        )}

        {/* Efek Kilap & Inner Rim 3D */}
        <span className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-br from-white/40 via-transparent to-black/20 shadow-[inset_0_1px_1.5px_rgba(255,255,255,0.65)]" />
      </span>

      {/* Sisi Kiri: Label ID */}
      <span
        aria-hidden="true"
        className={[
          "relative z-20 flex h-full flex-1 items-center justify-center pr-2 pl-1 text-xs font-extrabold tracking-wider text-slate-600 transition-opacity duration-200",
          isEn ? "opacity-0" : "opacity-100",
        ].join(" ")}
      >
        ID
      </span>

      {/* Sisi Kanan: Label EN */}
      <span
        aria-hidden="true"
        className={[
          "relative z-20 flex h-full flex-1 items-center justify-center pr-1 pl-2 text-xs font-extrabold tracking-wider text-slate-600 transition-opacity duration-200",
          isEn ? "opacity-100" : "opacity-0",
        ].join(" ")}
      >
        EN
      </span>
    </button>
  );
}
