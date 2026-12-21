import Link from "next/link";
import { COMPANY_NAME } from "@kawan-lrs/shared";

const ADMIN_NAV_ITEMS = [
  { href: "/admin/dashboard", label: "Dashboard & CSI" },
  { href: "/admin/surveys", label: "Data Survei" },
  { href: "/admin/complaints", label: "Keluhan & Kanban SLA" },
  { href: "/admin/qr-links", label: "QR & Tautan Proyek" },
  { href: "/admin/master-data", label: "Master Proyek & Personel" },
  { href: "/admin/settings", label: "Pengaturan & Notifikasi" },
  { href: "/admin/rbac", label: "RBAC & Audit Trail" },
] as const;

/**
 * Layout terproteksi untuk seluruh halaman internal Portal Admin (`/admin/(protected)/**`).
 * Pada tahap implementasi CORE-01 & MOD-08, layout ini membungkus route guard sesi + RBAC.
 */
export default function AdminProtectedLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="flex min-h-screen bg-[var(--c-surface-canvas)]">
      <aside className="hidden w-64 shrink-0 border-r border-[var(--c-border-subtle)] bg-white lg:flex lg:flex-col">
        <div className="kawan-light-rail w-full" />
        <div className="border-b border-[var(--c-border-subtle)] px-5 py-4">
          <p className="text-sm font-bold text-[var(--c-lrs-blue)]">KAWAN LRS Admin</p>
          <p className="text-xs text-[var(--c-text-muted)]">{COMPANY_NAME}</p>
        </div>
        <nav aria-label="Admin Navigation" className="flex-1 space-y-1 p-3">
          {ADMIN_NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="block rounded-lg px-3 py-2 text-sm font-medium text-[var(--c-text-primary)] transition-colors hover:bg-[var(--c-lrs-blue-light)] hover:text-[var(--c-lrs-blue)]"
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-[var(--c-border-subtle)] p-3 text-xs text-[var(--c-text-muted)]">
          <Link href="/admin/login" className="font-medium text-[var(--c-lrs-blue)] hover:underline">
            Halaman Login Admin
          </Link>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-[var(--c-border-subtle)] bg-white px-6 py-3.5">
          <span className="text-sm font-semibold text-[var(--c-text-primary)]">
            Portal Internal — Protected Route Group
          </span>
          <span className="rounded-md bg-[var(--c-lrs-blue-light)] px-2.5 py-1 text-xs font-semibold text-[var(--c-lrs-blue)]">
            WIB (Asia/Jakarta)
          </span>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
