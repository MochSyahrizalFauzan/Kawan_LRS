import Link from "next/link";
import { COMPANY_NAME } from "@kawan-lrs/shared";

export default function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="kawan-circuit-canvas min-h-screen">
      <div className="kawan-light-rail w-full" />
      <header className="border-b border-[var(--c-border-subtle)] bg-white/90 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex flex-col">
            <span className="text-sm font-bold tracking-tight text-[var(--c-lrs-blue)]">
              KAWAN LRS
            </span>
            <span className="text-xs text-[var(--c-text-muted)]">{COMPANY_NAME}</span>
          </Link>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <span className="rounded-md border border-[var(--c-border-subtle)] bg-[var(--c-surface-canvas)] px-2.5 py-1 text-[var(--c-lrs-blue)]">
              ID | EN
            </span>
            <Link
              href="/admin/login"
              className="text-[var(--c-text-muted)] transition-colors hover:text-[var(--c-lrs-blue)]"
            >
              Portal Internal
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
