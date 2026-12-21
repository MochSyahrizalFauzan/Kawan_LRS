export default async function QrShortLinkPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;

  return (
    <section className="rounded-2xl border border-[var(--c-border-subtle)] bg-white p-6 shadow-xs">
      <p className="text-xs font-semibold text-[var(--c-lrs-blue)] uppercase">
        MOD-01 / MOD-05 • QR Resolver
      </p>
      <h1 className="mt-1 text-xl font-bold text-[var(--c-text-primary)]">
        Validasi Tautan QR: <span className="font-mono">{code}</span>
      </h1>
      <p className="mt-2 text-sm text-[var(--c-text-muted)]">
        Placeholder resolver QR pendek. Pada tahap implementasi penuh akan memvalidasi status
        aktif/kedaluwarsa, meneruskan parameter proyek, atau langsung masuk kategori terkunci.
      </p>
    </section>
  );
}
