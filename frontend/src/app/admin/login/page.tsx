"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import {
  COMPANY_NAME,
  SMAP_ISO_37001_URL,
  type AuthSessionResponse,
} from "@kawan-lrs/shared";
import { KawanAmbientBg } from "@/components/kawan-ambient-bg";
import { ApiError, apiFetch } from "@/lib/api-client";
import { getFirstPermittedAdminPath, sanitizeAdminRedirect } from "@/lib/auth-context";

function AdminLoginFormCard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeRedirect = sanitizeAdminRedirect(searchParams.get("redirect"));

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await apiFetch<AuthSessionResponse>("/api/auth/me", {
          method: "GET",
          skipAuthRefresh: true,
        });
        if (!active) return;
        const target = safeRedirect ?? getFirstPermittedAdminPath(session.permissions);
        router.replace(target);
      } catch {
        if (active) setCheckingSession(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [router, safeRedirect]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const session = await apiFetch<AuthSessionResponse>("/api/auth/login", {
        method: "POST",
        skipAuthRefresh: true,
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });
      const target = safeRedirect ?? getFirstPermittedAdminPath(session.permissions);
      router.replace(target);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 429) {
          setErrorMessage(
            "Terlalu banyak percobaan login dari IP Anda. Silakan tunggu beberapa menit sebelum mencoba kembali.",
          );
        } else {
          setErrorMessage(error.message);
        }
      } else {
        setErrorMessage("Tidak dapat terhubung ke server autentikasi. Periksa koneksi Anda.");
      }
      setSubmitting(false);
    }
  }

  return (
    <div className="kawan-auth-enter mx-auto w-full max-w-[420px]">
      <div className="kawan-auth-card overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95">
        {/* Garis Aksen Atas dengan Kilau Cahaya Berjalan Halus */}
        <div className="kawan-light-rail h-1 w-full" aria-hidden="true" />

        {/* Sapuan Cahaya Sangat Halus Melintasi Permukaan Kartu */}
        <div className="kawan-card-light-sweep" aria-hidden="true" />

        <div className="relative z-10 p-5 sm:p-7">
          {/* Eyebrow Khusus Mobile/Tablet */}
          <p className="mb-1.5 text-[11px] font-semibold tracking-[0.16em] text-slate-500 uppercase lg:hidden">
            PORTAL INTERNAL LRS
          </p>

          {/* Heading & Subjudul dengan Lencana Ikon Perisai */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Masuk</h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">
                Gunakan akun internal {COMPANY_NAME} Anda.
              </p>
            </div>
            <span
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#2E3192]/15 bg-[#2E3192]/8 text-[#2E3192] sm:inline-flex"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2L4 5v6c0 5.55 3.84 10.74 8 12 4.16-1.26 8-6.45 8-12V5l-8-3z" />
                <circle cx="12" cy="11" r="2" />
                <path d="M12 13v3" />
              </svg>
            </span>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-snug text-red-700 transition-all duration-200 sm:text-sm"
            >
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            {/* Email Korporat atau Username */}
            <div>
              <label htmlFor="admin-login-identifier" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Email Korporat atau Username
              </label>
              <div className="relative">
                <span
                  className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400"
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="M22 7l-10 6L2 7" />
                  </svg>
                </span>
                <input
                  id="admin-login-identifier"
                  name="username"
                  type="text"
                  required
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  enterKeyHint="next"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  disabled={submitting || checkingSession}
                  placeholder="nama@lrs.co.id atau username"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300/90 bg-slate-50/50 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.05)] transition-all duration-200 ease-out focus:border-[#2E3192] focus:bg-white focus:ring-4 focus:ring-[#2E3192]/10 focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>

            {/* Kata Sandi + Toggle Mata */}
            <div>
              <label htmlFor="admin-login-password" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Kata Sandi
              </label>
              <div className="relative">
                <span
                  className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400"
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="11" width="18" height="11" rx="2" />
                    <path d="M7 11V7a5 5 0 0110 0v4" />
                  </svg>
                </span>
                <input
                  id="admin-login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  enterKeyHint="done"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting || checkingSession}
                  placeholder="Masukkan kata sandi"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300/90 bg-slate-50/50 py-2.5 pr-11 pl-10 text-sm text-slate-900 placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.05)] transition-all duration-200 ease-out focus:border-[#2E3192] focus:bg-white focus:ring-4 focus:ring-[#2E3192]/10 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3 text-slate-400 transition-colors duration-200 hover:text-slate-700"
                >
                  {showPassword ? (
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20C7 20 2.73 16.11 1 12a21.77 21.77 0 0 1 5.06-6.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c5 0 9.27 3.89 11 8a21.75 21.75 0 0 1-2.16 3.19" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Baris Opsi: Portal Klien & Bantuan Akses */}
            <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
              <Link href="/" className="font-medium text-slate-500 transition-colors duration-200 hover:text-[#2E3192]">
                ← Portal Klien
              </Link>
              <button
                type="button"
                onClick={() => setShowHelp((prev) => !prev)}
                className="cursor-pointer font-semibold text-slate-500 transition-colors duration-200 hover:text-[#2E3192]"
              >
                Bantuan akses?
              </button>
            </div>

            {showHelp && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
                Hubungi <strong className="text-slate-800">Super Admin {COMPANY_NAME}</strong> (Dep. Sistem Informasi)
                untuk bantuan pendaftaran atau reset akun.
              </div>
            )}

            {/* Tombol Submit 3D Tactile Korporat */}
            <div className="pt-1">
              <button
                type="submit"
                disabled={submitting || checkingSession}
                className="kawan-btn-3d group inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-all duration-200 ease-out disabled:cursor-not-allowed disabled:opacity-60"
              >
                {(submitting || checkingSession) && (
                  <span
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {submitting
                    ? "Memverifikasi..."
                    : checkingSession
                      ? "Memeriksa sesi..."
                      : "Masuk ke Dashboard"}
                </span>
                {!submitting && !checkingSession && (
                  <span
                    aria-hidden="true"
                    className="transition-transform duration-200 ease-out group-hover:translate-x-1"
                  >
                    →
                  </span>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <div className="relative grid min-h-dvh w-full overflow-x-hidden bg-white text-slate-900 antialiased selection:bg-[#2E3192] selection:text-white lg:h-dvh lg:grid-cols-12 lg:overflow-hidden">
      {/* Background Mobile/Tablet (< lg) — Reuse Komponen Gateway */}
      <KawanAmbientBg className="opacity-75 lg:hidden" />

      {/* Panel Kiri Desktop (lg:col-span-5) — Identik components/auth/brand-panel.blade.php */}
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-slate-200/80 bg-slate-50/70 p-10 lg:col-span-5 lg:flex xl:p-12">
        <KawanAmbientBg className="opacity-85" />

        {/* Atas: Logo Resmi PT Len Railway Systems */}
        <div className="relative z-10">
          <Link href="/" className="inline-flex items-center focus:outline-none">
            <Image
              src="/images/logo.png"
              alt={COMPANY_NAME}
              width={180}
              height={48}
              priority
              className="h-11 w-auto object-contain"
            />
          </Link>
        </div>

        {/* Tengah: Identitas Minimalis KAWAN LRS */}
        <div className="relative z-10 my-auto max-w-sm py-12">
          <p className="text-xs font-semibold tracking-[0.16em] text-slate-500 uppercase">
            PORTAL INTERNAL LRS
          </p>
          <h2 className="mt-2 text-4xl leading-tight font-extrabold tracking-tight text-slate-900">
            KAWAN LRS
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Sistem Terpadu Survei Kepuasan &amp; Pengaduan Keluhan Pelanggan {COMPANY_NAME}.
          </p>
        </div>

        {/* Bawah: Tautan SMAP ISO 37001 */}
        <div className="relative z-10">
          <a
            href={SMAP_ISO_37001_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center text-xs font-medium text-slate-500 transition-colors duration-200 hover:text-[#2E3192]"
          >
            SMAP ISO 37001 • Komitmen Integritas ↗
          </a>
        </div>
      </aside>

      {/* Panel Kanan Desktop / Konten Penuh Mobile (lg:col-span-7) */}
      <main className="relative z-10 flex min-h-dvh flex-col justify-between overflow-hidden bg-transparent lg:col-span-7 lg:h-dvh lg:bg-white">
        {/* Halo Cahaya Ambient Halus di Belakang Form (Radial Gradient Murni, Tanpa filter: blur) */}
        <div
          className="pointer-events-none absolute -top-28 -right-24 hidden h-[460px] w-[460px] rounded-full select-none lg:block"
          style={{
            background:
              "radial-gradient(circle, rgba(46, 49, 146, 0.055) 0%, rgba(14, 165, 233, 0.03) 45%, transparent 70%)",
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 left-10 hidden h-[400px] w-[400px] rounded-full select-none lg:block"
          style={{
            background:
              "radial-gradient(circle, rgba(217, 65, 38, 0.035) 0%, rgba(46, 49, 146, 0.025) 45%, transparent 72%)",
          }}
          aria-hidden="true"
        />

        {/* Header Mobile (< lg) */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 bg-white/85 px-5 py-3.5 backdrop-blur-xs lg:hidden">
          <Link href="/" className="inline-flex items-center">
            <Image
              src="/images/logo.png"
              alt={COMPANY_NAME}
              width={140}
              height={36}
              priority
              className="h-8 w-auto object-contain"
            />
          </Link>
        </header>

        {/* Area Tengah: Kartu Form Login */}
        <div className="flex flex-1 items-center justify-center px-5 py-5 sm:px-10 lg:px-14 lg:py-4">
          <Suspense
            fallback={
              <div className="h-72 w-full max-w-[420px] animate-pulse rounded-2xl border border-slate-200 bg-white" />
            }
          >
            <AdminLoginFormCard />
          </Suspense>
        </div>

        {/* Footer Desktop & Mobile */}
        <footer className="shrink-0 space-y-1.5 px-5 py-4 text-center sm:px-10 lg:px-14">
          <div className="lg:hidden">
            <a
              href={SMAP_ISO_37001_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center text-xs font-medium text-slate-500 transition-colors duration-200 hover:text-[#2E3192]"
            >
              SMAP ISO 37001 • Komitmen Integritas ↗
            </a>
          </div>
          <p className="text-xs text-slate-400">
            © {new Date().getFullYear()} {COMPANY_NAME}
          </p>
        </footer>
      </main>
    </div>
  );
}
