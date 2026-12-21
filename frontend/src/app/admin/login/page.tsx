import Link from "next/link";
import { COMPANY_NAME } from "@kawan-lrs/shared";

/**
 * Halaman Login Portal Internal (/admin/login).
 * Sengaja dipisahkan dari route group `admin/(protected)/` agar tidak mewarisi
 * layout sidebar admin maupun guard sesi internal.
 */
export default function AdminLoginPage() {
  return (
    <div className="kawan-circuit-canvas flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--c-border-subtle)] bg-white shadow-lg">
        <div className="kawan-light-rail w-full" />
        <div className="p-6 sm:p-8">
          <p className="text-xs font-semibold tracking-wide text-[var(--c-lrs-indigo)] uppercase">
            Portal Internal • {COMPANY_NAME}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[var(--c-text-primary)]">
            Masuk KAWAN LRS
          </h1>
          <p className="mt-2 text-sm text-[var(--c-text-muted)]">
            Placeholder halaman autentikasi admin (CORE-01). Terpisah penuh dari layout sidebar
            portal internal.
          </p>
          <div className="mt-6 flex items-center justify-between text-xs">
            <Link href="/" className="font-medium text-[var(--c-lrs-blue)] hover:underline">
              ← Kembali ke Portal Publik
            </Link>
            <Link
              href="/admin/dashboard"
              className="rounded-lg bg-[var(--c-lrs-indigo)] px-3.5 py-2 font-semibold text-white hover:bg-[var(--c-lrs-indigo-dark)]"
            >
              Pratinjau Dashboard →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
