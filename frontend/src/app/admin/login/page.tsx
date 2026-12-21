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
    <div className="mx-auto w-full max-w-[430px]">
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_12px_36px_-12px_rgba(0,59,115,0.12)]">
        <div className="kawan-light-rail w-full" aria-hidden="true" />
        <div className="p-6 sm:p-8">
          <p className="mb-1 text-[11px] font-semibold tracking-[0.16em] text-slate-500 uppercase lg:hidden">
            Portal Internal · {COMPANY_NAME}
          </p>

          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Masuk Portal Internal</h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">
                Gunakan akun korporat PT Len Railway Systems untuk mengakses dashboard mutu &amp; RBAC.
              </p>
            </div>
            <span
              className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2E3192]/15 bg-[#2E3192]/8 text-[#2E3192] sm:inline-flex"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2L4 5v6c0 5.55 3.84 10.74 8 12 4.16-1.26 8-6.45 8-12V5l-8-3z" />
                <circle cx="12" cy="11" r="2" />
                <path d="M12 13v3" />
              </svg>
            </span>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs leading-snug font-medium text-rose-700 sm:text-sm"
            >
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="admin-login-identifier" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Email Korporat atau Username
              </label>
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
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[var(--c-lrs-indigo)] focus:bg-white focus:ring-4 focus:ring-[#2E3192]/10 focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label htmlFor="admin-login-password" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Kata Sandi
              </label>
              <div className="relative">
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
                  placeholder="Masukkan kata sandi Anda"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50/60 py-2.5 pr-12 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[var(--c-lrs-indigo)] focus:bg-white focus:ring-4 focus:ring-[#2E3192]/10 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  className="absolute inset-y-0 right-0 flex min-w-[44px] items-center justify-center text-slate-500 transition-colors hover:text-slate-800"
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

            <div className="flex items-center justify-between gap-2 text-xs">
              <Link href="/" className="font-medium text-[var(--c-lrs-blue)] hover:underline">
                ← Portal Publik
              </Link>
              <button
                type="button"
                onClick={() => setShowHelp((prev) => !prev)}
                className="font-semibold text-slate-500 transition-colors hover:text-[var(--c-lrs-indigo)]"
              >
                Butuh bantuan akses?
              </button>
            </div>

            {showHelp && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
                Untuk pendaftaran akun baru atau reset kata sandi, hubungi{" "}
                <strong className="text-slate-800">Departemen Sistem Informasi (Dep. SI)</strong> selaku Super Admin
                KAWAN LRS.
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || checkingSession}
              className="kawan-btn-primary inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-all disabled:cursor-not-allowed disabled:opacity-60"
            >
              {(submitting || checkingSession) && (
                <span
                  className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  aria-hidden="true"
                />
              )}
              <span>{submitting ? "Memverifikasi sesi..." : checkingSession ? "Memeriksa sesi..." : "Masuk ke Portal Internal"}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <div className="relative grid min-h-dvh w-full overflow-x-hidden bg-white text-slate-900 lg:grid-cols-12">
      {/* Panel Kiri Desktop — Identitas Korporat PT Len Railway Systems */}
      <aside className="kawan-circuit-canvas relative hidden flex-col justify-between overflow-hidden border-r border-slate-200/80 p-10 lg:col-span-5 lg:flex xl:p-12">
        <div className="kawan-circuit-grid pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative z-10">
          <Link href="/" className="inline-flex items-center">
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

        <div className="relative z-10 my-auto max-w-sm py-10">
          <p className="text-xs font-semibold tracking-[0.16em] text-[var(--c-lrs-blue)] uppercase">
            Portal Internal Mutu · {COMPANY_NAME}
          </p>
          <h2 className="mt-2 text-4xl leading-tight font-extrabold tracking-tight text-slate-900">
            KAWAN LRS
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            Sistem Survei Kepuasan Pelanggan (FRM-QOP-06-02), Analitik Indeks CSI, Manajemen Keluhan SLA 48 Jam, dan
            Tata Kelola RBAC Terpadu.
          </p>
        </div>

        <div className="relative z-10 space-y-2">
          <a
            href={SMAP_ISO_37001_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center text-xs font-medium text-slate-500 transition-colors hover:text-[var(--c-lrs-indigo)]"
          >
            Komitmen SMAP ISO 37001 · lrs.co.id/about-us/smap ↗
          </a>
        </div>
      </aside>

      {/* Panel Kanan Desktop / Penuh Mobile */}
      <main className="relative z-10 flex min-h-dvh flex-col justify-between bg-slate-50/40 lg:col-span-7 lg:bg-white">
        <header className="flex items-center justify-between border-b border-slate-200/80 bg-white px-5 py-3.5 lg:hidden">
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
          <span className="rounded-md bg-[var(--c-lrs-blue-light)] px-2 py-1 text-[10px] font-bold text-[var(--c-lrs-blue)] uppercase">
            Portal Admin
          </span>
        </header>

        <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8 lg:px-14">
          <Suspense
            fallback={
              <div className="h-72 w-full max-w-[430px] animate-pulse rounded-2xl border border-slate-200 bg-white" />
            }
          >
            <AdminLoginFormCard />
          </Suspense>
        </div>

        <footer className="space-y-1 px-5 py-4 text-center">
          <div className="lg:hidden">
            <a
              href={SMAP_ISO_37001_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-slate-500 hover:text-[var(--c-lrs-indigo)]"
            >
              Komitmen SMAP ISO 37001 ↗
            </a>
          </div>
          <p className="text-xs text-slate-400">
            © {new Date().getFullYear()} {COMPANY_NAME} · Unit Sistem Manajemen &amp; Dep. SI
          </p>
        </footer>
      </main>
    </div>
  );
}
