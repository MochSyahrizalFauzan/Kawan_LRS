import Link from "next/link";
import { Suspense } from "react";
import { COMPANY_NAME, SMAP_ISO_37001_URL } from "@kawan-lrs/shared";
import { PublicHeader, PublicPortalProvider } from "@/modules/public-portal";

function PublicHeaderFallback() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/90 bg-white/95">
      <div className="kawan-light-rail w-full" aria-hidden="true" />
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
        <span className="text-sm font-black text-[var(--c-lrs-blue)]">{COMPANY_NAME}</span>
      </div>
    </header>
  );
}

export default function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="kawan-circuit-canvas flex min-h-dvh flex-col overflow-x-hidden">
      <Suspense fallback={<PublicHeaderFallback />}>
        <PublicPortalProvider>
          <PublicHeader />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 sm:py-10">
            {children}
          </main>
        </PublicPortalProvider>
      </Suspense>

      <footer className="border-t border-slate-200/90 bg-white/90 py-4 text-xs text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <p className="font-semibold text-slate-600">
            KAWAN LRS • {COMPANY_NAME}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href={SMAP_ISO_37001_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[var(--c-lrs-blue)] hover:underline"
            >
              SMAP ISO 37001 ↗
            </a>
            <Link href="/admin/login" className="hover:text-[var(--c-lrs-blue)]">
              Portal Internal
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
