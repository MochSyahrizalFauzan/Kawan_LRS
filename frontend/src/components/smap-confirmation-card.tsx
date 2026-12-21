import Image from "next/image";
import Link from "next/link";
import { COMPANY_NAME, SMAP_ISO_37001_URL, type Language } from "@kawan-lrs/shared";

export interface SmapConfirmationCardProps {
  readonly lang?: Language;
  readonly variant: "survey" | "complaint";
  readonly submittedAtWib: string;
  readonly projectLabel?: string;
  readonly referenceNo?: string;
  readonly categoryLabel?: string;
  readonly attachmentCount?: number;
  readonly smapUrl?: string;
  readonly gatewayHref?: string;
  readonly onReset?: () => void;
}

/**
 * Komponen terisolasi Kartu Konfirmasi Resmi + Komitmen SMAP ISO 37001.
 * Varian `complaint` bersifat satu arah (sengaja tidak menampilkan nomor tiket pelacakan publik).
 */
export function SmapConfirmationCard({
  lang = "id",
  variant,
  submittedAtWib,
  projectLabel,
  referenceNo,
  categoryLabel,
  attachmentCount,
  smapUrl = SMAP_ISO_37001_URL,
  gatewayHref = "/",
  onReset,
}: SmapConfirmationCardProps) {
  const isEn = lang === "en";

  const badge =
    variant === "survey"
      ? isEn
        ? "Survey Received • FRM-QOP-06-02"
        : "Survei Diterima • FRM-QOP-06-02"
      : isEn
        ? "One-Way Complaint Received"
        : "Laporan Keluhan Diterima";

  const title =
    variant === "survey"
      ? isEn
        ? "Thank You for Your Valuable Feedback"
        : "Terima Kasih atas Masukan Anda"
      : isEn
        ? "Your Report Has Been Received"
        : "Laporan Anda Telah Kami Terima";

  const subtitle =
    variant === "survey"
      ? isEn
        ? `Your satisfaction evaluation has been securely recorded by ${COMPANY_NAME} to continuously improve our quality of service.`
        : `Penilaian kepuasan Anda telah tercatat dengan aman di ${COMPANY_NAME} sebagai dasar peningkatan mutu layanan kami.`
      : isEn
        ? `Your report has been forwarded to the internal Quality Management & Project team of ${COMPANY_NAME} for immediate follow-up within our 48-hour SLA.`
        : `Laporan Anda telah diteruskan ke tim Manajemen Mutu & Proyek internal ${COMPANY_NAME} untuk segera ditindaklanjuti sesuai SLA penanganan 48 jam.`;

  return (
    <section
      aria-live="polite"
      className="mx-auto max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="kawan-light-rail w-full" aria-hidden="true" />

      <div className="space-y-5 p-6 sm:p-8">
        {/* Header Sukses & Identitas Korporat */}
        <div className="flex flex-col items-center text-center">
          <Image
            src="/images/logo.png"
            alt={COMPANY_NAME}
            width={120}
            height={52}
            className="h-9 w-auto object-contain"
          />

          <div className="mt-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-4 ring-emerald-50/70">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>

          <span className="mt-3 inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-800">
            {badge}
          </span>

          <h2 className="mt-2.5 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            {title}
          </h2>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-slate-600">{subtitle}</p>
        </div>

        {/* Ringkasan Tanda Terima */}
        <dl className="grid gap-2.5 rounded-2xl border border-slate-200/90 bg-slate-50/80 p-4 text-sm">
          {variant === "survey" && referenceNo && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-xs font-semibold text-slate-500">
                {isEn ? "Reference Number" : "Nomor Referensi"}
              </dt>
              <dd className="font-mono text-xs font-extrabold text-[var(--c-lrs-blue)]">
                {referenceNo}
              </dd>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-xs font-semibold text-slate-500">
              {isEn ? "Submitted At (WIB)" : "Tanggal & Waktu Kirim (WIB)"}
            </dt>
            <dd className="font-mono text-xs font-bold text-slate-900 tabular-nums">{submittedAtWib}</dd>
          </div>

          {projectLabel && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-xs font-semibold text-slate-500">
                {isEn ? "Project / Unit" : "Proyek / Unit"}
              </dt>
              <dd className="text-right text-xs font-bold text-slate-800">{projectLabel}</dd>
            </div>
          )}

          {categoryLabel && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-xs font-semibold text-slate-500">
                {isEn ? "Category" : "Kategori Evaluasi"}
              </dt>
              <dd className="text-right text-xs font-bold text-slate-800">{categoryLabel}</dd>
            </div>
          )}

          {variant === "complaint" && attachmentCount !== undefined && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-xs font-semibold text-slate-500">
                {isEn ? "Attachments Uploaded" : "Lampiran Terunggah"}
              </dt>
              <dd className="font-mono text-xs font-bold text-slate-800 tabular-nums">
                {attachmentCount} {isEn ? "file(s)" : "berkas"}
              </dd>
            </div>
          )}
        </dl>

        {/* Banner Komitmen SMAP ISO 37001 */}
        <a
          href={smapUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/60 p-4 transition-colors hover:border-[var(--c-lrs-blue)] hover:bg-blue-50"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--c-lrs-blue)]/10 text-[var(--c-lrs-blue)] transition-colors group-hover:bg-[var(--c-lrs-blue)] group-hover:text-white">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 4v5c0 4.5-3 8.2-7 9-4-.8-7-4.5-7-9V7l7-4z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 12.2l1.8 1.8 3.4-3.8" />
              </svg>
            </span>
            <div>
              <p className="text-[11px] font-extrabold tracking-wider text-[var(--c-lrs-blue)] uppercase">
                SMAP • ISO 37001
              </p>
              <p className="text-xs font-bold text-slate-900">
                {isEn ? "Anti-Bribery Management System" : "Sistem Manajemen Anti Penyuapan"}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                {isEn
                  ? `Integrity & anti-bribery commitment of ${COMPANY_NAME}`
                  : `Komitmen integritas dan anti penyuapan ${COMPANY_NAME}`}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-xl bg-[var(--c-lrs-blue)] px-3.5 py-2 text-xs font-bold text-white transition-colors group-hover:bg-[var(--c-lrs-blue-dark)]">
            <span>{isEn ? "Learn More" : "Lihat Komitmen"}</span>
            <span aria-hidden="true">↗</span>
          </span>
        </a>

        {/* Aksi Penutup */}
        <div className="flex flex-col items-center justify-center gap-2.5 border-t border-slate-100 pt-4 sm:flex-row">
          <Link
            href={gatewayHref}
            className="kawan-btn-primary inline-flex w-full items-center justify-center rounded-xl px-5 py-2.5 text-sm font-bold text-white sm:w-auto"
          >
            {isEn ? "Back to Service Gateway" : "Kembali ke Gerbang Layanan"}
          </Link>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:w-auto"
            >
              {variant === "survey"
                ? isEn
                  ? "Submit Another Survey"
                  : "Isi Survei Lainnya"
                : isEn
                  ? "Submit Another Report"
                  : "Kirim Laporan Lainnya"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
