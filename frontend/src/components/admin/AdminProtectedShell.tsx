"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { COMPANY_NAME } from "@kawan-lrs/shared";
import {
  ADMIN_NAV_ITEMS,
  AdminAuthProvider,
  canAccessAdminPath,
  getFirstPermittedAdminPath,
  useAdminAuth,
} from "@/lib/auth-context";
import { NotificationBell } from "@/modules/settings";

const SIDEBAR_COLLAPSE_KEY = "kawan_admin_sidebar_collapsed";

function NavIcon({ href }: { href: string }) {
  const cls = "h-5 w-5 shrink-0";
  switch (href) {
    case "/admin/dashboard":
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.9">
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      );
    case "/admin/surveys":
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
          <path d="M9 12h6M9 16h4" />
        </svg>
      );
    case "/admin/complaints":
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M12 9v4M12 17h.01" />
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
        </svg>
      );
    case "/admin/qr-links":
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.9">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2" />
        </svg>
      );
    case "/admin/master-data":
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.9">
          <ellipse cx="12" cy="5" rx="8" ry="3" />
          <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
          <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
        </svg>
      );
    case "/admin/settings":
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth="1.9">
          <path d="M12 2L4 5v6c0 5.55 3.84 10.74 8 12 4.16-1.26 8-6.45 8-12V5l-8-3z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      );
  }
}

function ProtectedShellInner({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { status, user, permissions, hasAnyPermission, logout } = useAdminAuth();

  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      const target = pathname ? `?redirect=${encodeURIComponent(pathname)}` : "";
      router.replace(`/admin/login${target}`);
    }
  }, [status, pathname, router]);

  function toggleCollapse() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }

  async function handleLogout() {
    await logout();
    router.replace("/admin/login");
  }

  // Anti-FOUC: tampilkan layar pemuatan bersih hingga `/api/auth/me` selesai diverifikasi
  if (status !== "authenticated" || !user) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--c-surface-canvas)] px-4">
        <div className="w-full max-w-sm rounded-2xl border border-[var(--c-border-subtle)] bg-white p-6 text-center shadow-xs">
          <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-3 border-slate-200 border-t-[var(--c-lrs-blue)]" />
          <p className="text-sm font-semibold text-slate-800">Memverifikasi Sesi Portal Internal...</p>
          <p className="mt-1 text-xs text-slate-500">{COMPANY_NAME}</p>
        </div>
      </div>
    );
  }

  const visibleNavItems = ADMIN_NAV_ITEMS.filter((item) => hasAnyPermission(item.requiredAnyPermissions));
  const currentNav = ADMIN_NAV_ITEMS.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  const isRouteAllowed = canAccessAdminPath(pathname, permissions);
  const firstPermittedPath = getFirstPermittedAdminPath([...permissions]);

  return (
    <div className="flex min-h-dvh w-full overflow-x-hidden bg-[var(--c-surface-canvas)] text-[var(--c-text-primary)]">
      {/* Backdrop Mobile Drawer */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Tutup menu navigasi"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* Sidebar Navigasi Korporat + Focus Mode */}
      <aside
        aria-label="Navigasi Portal Internal"
        className={[
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-slate-200/90 bg-white shadow-[4px_0_24px_-6px_rgba(15,23,42,0.08)] transition-all duration-200 lg:sticky lg:top-0 lg:h-dvh",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          collapsed ? "w-64 lg:w-20" : "w-64 lg:w-72",
        ].join(" ")}
      >
        <div className="kawan-light-rail w-full shrink-0" aria-hidden="true" />

        {/* Header Brand + Focus Mode Toggle */}
        <div
          className={[
            "flex shrink-0 items-center border-b border-slate-100 p-4",
            collapsed ? "justify-between lg:flex-col lg:justify-center lg:gap-2 lg:px-2 lg:py-3" : "justify-between gap-2",
          ].join(" ")}
        >
          <div className="flex min-w-0 items-center gap-3 overflow-hidden">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-1 shadow-2xs">
              <Image
                src="/images/logo.png"
                alt={COMPANY_NAME}
                width={32}
                height={32}
                className="h-7 w-auto object-contain"
              />
            </div>
            <div className={collapsed ? "min-w-0 lg:hidden" : "min-w-0"}>
              <p className="truncate text-sm font-extrabold tracking-tight text-[var(--c-lrs-blue)]">KAWAN LRS</p>
              <span className="mt-0.5 inline-block rounded border border-blue-100 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[var(--c-lrs-blue)] uppercase">
                {user.role.name}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleCollapse}
            title={collapsed ? "Buka Menu Penuh" : "Mode Fokus (Ciutkan Sidebar)"}
            aria-label={collapsed ? "Buka Menu Penuh" : "Mode Fokus"}
            className="hidden shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-[var(--c-lrs-blue)] lg:inline-flex"
          >
            <svg
              viewBox="0 0 24 24"
              className={["h-5 w-5 transition-transform duration-200", collapsed ? "rotate-180" : ""].join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Tutup Menu"
            className="inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Daftar Menu Berbasis Effective Permissions */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          <p
            className={[
              "px-3 pb-1 text-[10px] font-extrabold tracking-wider text-slate-400 uppercase",
              collapsed ? "lg:hidden" : "",
            ].join(" ")}
          >
            Menu Utama
          </p>
          {visibleNavItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                title={item.label}
                aria-current={isActive ? "page" : undefined}
                className={[
                  "flex min-h-[42px] items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-bold transition-colors",
                  collapsed ? "lg:justify-center lg:px-2" : "",
                  isActive
                    ? "bg-[var(--c-lrs-blue)] text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100/80 hover:text-[var(--c-lrs-blue)]",
                ].join(" ")}
              >
                <NavIcon href={item.href} />
                <span className={["truncate", collapsed ? "lg:hidden" : ""].join(" ")}>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Footer Sidebar — Info User & Logout */}
        <div className="shrink-0 border-t border-slate-100 p-3">
          <div className={["mb-2 rounded-xl bg-slate-50 px-3 py-2", collapsed ? "lg:hidden" : ""].join(" ")}>
            <p className="truncate text-xs font-bold text-slate-800">{user.fullName}</p>
            <p className="truncate text-[11px] text-slate-500">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Keluar dari Portal Internal"
            className={[
              "flex min-h-[40px] w-full items-center gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50/70 px-3 py-2 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-100",
              collapsed ? "lg:justify-center lg:px-2" : "justify-center",
            ].join(" ")}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span className={collapsed ? "lg:hidden" : ""}>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Konten Utama */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--c-border-subtle)] bg-white/95 px-4 py-3 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                {currentNav?.label ?? "Portal Internal KAWAN LRS"}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">{COMPANY_NAME}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <NotificationBell />
            <span className="rounded-lg border border-blue-100 bg-[var(--c-lrs-blue-light)] px-2.5 py-1 text-[11px] font-bold text-[var(--c-lrs-blue)]">
              WIB (UTC+7)
            </span>
            <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs md:flex">
              <span className="font-semibold text-slate-800">{user.username}</span>
              <span className="text-slate-300">|</span>
              <span className="text-slate-600">{user.role.code}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {isRouteAllowed ? (
            children
          ) : (
            <section className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-xs">
              <p className="text-xs font-bold tracking-wider text-rose-600 uppercase">403 · Akses Terbatas</p>
              <h2 className="mt-1 text-lg font-bold text-slate-900">Izin Tidak Mencukupi</h2>
              <p className="mt-2 text-sm text-slate-600">
                Akun Anda ({user.role.name}) tidak memiliki izin RBAC untuk membuka halaman ini.
              </p>
              <Link
                href={firstPermittedPath}
                className="mt-5 inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[var(--c-lrs-blue)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--c-lrs-blue-dark)]"
              >
                Kembali ke Halaman Utama Anda
              </Link>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

export function AdminProtectedShell({ children }: { children: ReactNode }) {
  return (
    <AdminAuthProvider>
      <ProtectedShellInner>{children}</ProtectedShellInner>
    </AdminAuthProvider>
  );
}
