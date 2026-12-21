import { SMAP_ISO_37001_URL } from "@kawan-lrs/shared";

export default function PublicComplaintPage() {
  return (
    <section className="rounded-2xl border border-[var(--c-border-subtle)] bg-white p-6 shadow-xs">
      <p className="text-xs font-semibold text-[var(--c-lrs-red)] uppercase">
        MOD-01 • Keluhan Satu Arah
      </p>
      <h1 className="mt-1 text-xl font-bold text-[var(--c-text-primary)]">
        Portal Laporan Keluhan Pelanggan
      </h1>
      <p className="mt-2 text-sm text-[var(--c-text-muted)]">
        Placeholder formulir keluhan satu arah (tanpa pelacakan tiket publik) dengan kartu
        konfirmasi resmi SMAP ISO 37001 ({SMAP_ISO_37001_URL}).
      </p>
    </section>
  );
}
