import { COMPANY_NAME, SMAP_ISO_37001_URL, type Language } from "@kawan-lrs/shared";

export interface SmapConfirmationCardProps {
  lang?: Language;
  submittedAtWib: string;
  projectLabel?: string;
  variant: "survey" | "complaint";
}

/**
 * Komponen terisolasi Kartu Konfirmasi Resmi + Komitmen SMAP ISO 37001.
 * Keluhan bersifat satu arah (tanpa pelacakan status tiket publik).
 */
export function SmapConfirmationCard({
  lang = "id",
  submittedAtWib,
  projectLabel,
  variant,
}: SmapConfirmationCardProps) {
  const isEn = lang === "en";
  const title =
    variant === "survey"
      ? isEn
        ? "Thank You for Your Feedback"
        : "Terima Kasih atas Masukan Anda"
      : isEn
        ? "Your Report Has Been Received"
        : "Laporan Anda Telah Kami Terima";

  return (
    <section className="rounded-2xl border border-[var(--c-border-subtle)] bg-[var(--c-surface-card)] p-6 shadow-sm">
      <div className="kawan-light-rail mb-4 rounded-full" />
      <p className="text-xs font-semibold tracking-wide text-[var(--c-lrs-blue)] uppercase">
        {COMPANY_NAME} • KAWAN LRS
      </p>
      <h2 className="mt-1 text-xl font-bold text-[var(--c-text-primary)]">{title}</h2>
      <dl className="mt-4 grid gap-2 rounded-xl bg-[var(--c-surface-canvas)] p-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-[var(--c-text-muted)]">
            {isEn ? "Received At (WIB)" : "Waktu Diterima (WIB)"}
          </dt>
          <dd className="font-mono font-medium tabular-nums">{submittedAtWib}</dd>
        </div>
        {projectLabel ? (
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--c-text-muted)]">{isEn ? "Project" : "Proyek"}</dt>
            <dd className="font-medium">{projectLabel}</dd>
          </div>
        ) : null}
      </dl>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--c-lrs-blue-light)] bg-[var(--c-lrs-blue-light)]/60 p-4 text-sm">
        <div>
          <p className="font-semibold text-[var(--c-lrs-blue)]">SMAP • ISO 37001</p>
          <p className="text-xs text-[var(--c-text-muted)]">
            {isEn
              ? `Anti-Bribery Management System commitment — ${COMPANY_NAME}`
              : `Sistem Manajemen Anti Penyuapan — ${COMPANY_NAME}`}
          </p>
        </div>
        <a
          href={SMAP_ISO_37001_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg bg-[var(--c-lrs-blue)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--c-lrs-blue-dark)]"
        >
          {isEn ? "Learn More" : "Lihat Info"}
        </a>
      </div>
    </section>
  );
}
