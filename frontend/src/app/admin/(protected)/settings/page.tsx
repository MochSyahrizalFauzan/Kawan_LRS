export default function AdminSettingsPage() {
  return (
    <section className="rounded-2xl border border-[var(--c-border-subtle)] bg-white p-6 shadow-xs">
      <p className="text-xs font-semibold text-[var(--c-lrs-blue)] uppercase">MOD-07</p>
      <h1 className="mt-1 text-xl font-bold text-[var(--c-text-primary)]">Pengaturan & Notifikasi Email</h1>
      <p className="mt-2 text-sm text-[var(--c-text-muted)]">Placeholder konfigurasi target CSI, driver email (Resend/Mailtarget/SMTP/Log), dan log pengiriman.</p>
    </section>
  );
}