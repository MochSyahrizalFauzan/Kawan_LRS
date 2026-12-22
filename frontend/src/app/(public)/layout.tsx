import { Suspense } from "react";
import { COMPANY_NAME } from "@kawan-lrs/shared";
import { PublicChrome, PublicPortalProvider } from "@/modules/public-portal";

function PublicChromeFallback() {
  return (
    <div className="kawan-circuit-canvas flex min-h-dvh flex-col overflow-x-hidden">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95">
        <div className="h-1 w-full bg-gradient-to-r from-[#1E3A8A] via-sky-500 to-[#DC2626]" aria-hidden="true" />
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <span className="text-sm font-black text-[#1E3A8A]">{COMPANY_NAME}</span>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-7xl flex-1 items-center justify-center px-4 py-10">
        <div className="h-48 w-full max-w-xl animate-pulse rounded-2xl border border-slate-200 bg-white/80" />
      </main>
    </div>
  );
}

export default function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <Suspense fallback={<PublicChromeFallback />}>
      <PublicPortalProvider>
        <PublicChrome>{children}</PublicChrome>
      </PublicPortalProvider>
    </Suspense>
  );
}
