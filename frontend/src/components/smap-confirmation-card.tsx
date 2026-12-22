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
 * Porting 1:1 dari legacy-laravel/prototype_survey_LRS/resources/views/components/confirmation/*
 * Varian `complaint` bersifat satu arah (tidak menampilkan nomor tiket pelacakan publik).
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
  const isComplaint = variant === "complaint";

  const topGradientClass = isComplaint
    ? "bg-gradient-to-r from-[#D94126] to-[#2E3192]"
    : "bg-gradient-to-r from-[#2E3192] to-[#D94126]";

  const badge = isComplaint
    ? isEn
      ? "Complaint Successfully Received"
      : "Pengaduan Berhasil Diterima"
    : isEn
      ? "Survey Successfully Submitted"
      : "Survei Berhasil Terkirim";

  const title = isComplaint
    ? isEn
      ? "Your Report Has Been Received"
      : "Laporan Anda Telah Kami Terima"
    : isEn
      ? "Thank You for Your Feedback"
      : "Terima Kasih atas Masukan Anda";

  const subtitle = isComplaint
    ? isEn
      ? `Thank you for your report. ${COMPANY_NAME} internal team will review and follow up on this issue within our 48-hour SLA.`
      : `Terima kasih atas laporan Anda. Tim internal ${COMPANY_NAME} akan meninjau dan menindaklanjuti kendala tersebut sesuai SLA 48 jam.`
    : isEn
      ? `Your evaluation has been saved and helps ${COMPANY_NAME} improve service quality.`
      : `Evaluasi Anda telah tersimpan dan membantu ${COMPANY_NAME} meningkatkan mutu layanan.`;

  const summaryHeading = isComplaint
    ? isEn
      ? "COMPLAINT SUMMARY"
      : "RINGKASAN PENGADUAN"
    : isEn
      ? "SURVEY SUMMARY"
      : "RINGKASAN SURVEI";

  const statusValue = isComplaint
    ? isEn
      ? "Received for Internal Review"
      : "Diterima untuk Peninjauan Internal"
    : isEn
      ? "Saved"
      : "Tersimpan";

  return (
    <section
      aria-live="polite"
      className="relative flex min-h-[calc(100dvh-14rem)] flex-col justify-center bg-transparent px-1 py-4 sm:py-8"
    >
      <div className="relative z-10 mx-auto w-full max-w-lg overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-xl shadow-slate-900/5">
        {/* Garis Aksen Atas */}
        <div className={`h-1.5 w-full ${topGradientClass}`} aria-hidden="true" />

        <div className="space-y-4 p-5 text-center sm:p-6">
          {/* Ikon 3-Ring Konsentris (Emerald Checkmark / Sky Shield) */}
          {isComplaint ? (
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-sky-50/90" aria-hidden="true">
              <div className="flex h-[60px] w-[60px] items-center justify-center rounded-full bg-cyan-100/85">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-sky-600 text-white shadow-sm shadow-sky-600/25">
                  <svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
                    />
                  </svg>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-50/90" aria-hidden="true">
              <div className="flex h-[60px] w-[60px] items-center justify-center rounded-full bg-emerald-100/90">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm shadow-emerald-600/25">
                  <svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.6" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                  </svg>
                </div>
              </div>
            </div>
          )}

          {/* Badge, Judul & Subjudul */}
          <div className="space-y-2.5">
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-700">
                <span aria-hidden="true">✓</span>
                <span>{badge}</span>
              </span>
            </div>

            <h2 className="text-2xl leading-tight font-black tracking-tight text-slate-900 sm:text-3xl">
              {title}
            </h2>

            <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500 sm:text-sm">
              {subtitle}
            </p>
          </div>

          {/* Blok Ringkasan Tanda Terima */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50/70 text-left">
            <div className="border-b border-slate-200/80 px-4 py-3 sm:px-5">
              <h3 className="text-[11px] font-extrabold tracking-wider text-slate-600 uppercase">
                {summaryHeading}
              </h3>
            </div>

            <dl className="divide-y divide-slate-200/70 text-xs sm:text-sm">
              {!isComplaint && referenceNo && (
                <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
                  <dt className="shrink-0 pt-0.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                    {isEn ? "REFERENCE NO." : "NO. REFERENSI"}
                  </dt>
                  <dd className="min-w-0 font-mono font-extrabold break-words text-[#2E3192] sm:text-right">
                    {referenceNo}
                  </dd>
                </div>
              )}

              <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
                <dt className="shrink-0 pt-0.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  {isEn ? "RECEIVED AT" : "WAKTU DITERIMA"}
                </dt>
                <dd className="min-w-0 font-bold break-words text-slate-800 tabular-nums sm:text-right">
                  <time>{submittedAtWib}</time>
                </dd>
              </div>

              <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
                <dt className="shrink-0 pt-0.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  {isComplaint
                    ? isEn
                      ? "PROJECT / UNIT"
                      : "PROYEK / UNIT"
                    : isEn
                      ? "PROJECT"
                      : "PROYEK"}
                </dt>
                <dd className="min-w-0 leading-snug font-bold break-words text-slate-800 sm:text-right">
                  {projectLabel ||
                    (isEn
                      ? `General Services — ${COMPANY_NAME}`
                      : `Layanan Umum ${COMPANY_NAME}`)}
                </dd>
              </div>

              {categoryLabel && (
                <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
                  <dt className="shrink-0 pt-0.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                    {isComplaint
                      ? isEn
                        ? "COMPLAINT CATEGORY"
                        : "KATEGORI KELUHAN"
                      : isEn
                        ? "CATEGORY"
                        : "KATEGORI"}
                  </dt>
                  <dd className="min-w-0 leading-snug font-bold break-words text-slate-800 sm:text-right">
                    {categoryLabel}
                  </dd>
                </div>
              )}

              {isComplaint && attachmentCount !== undefined && (
                <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
                  <dt className="shrink-0 pt-0.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                    {isEn ? "ATTACHMENTS" : "LAMPIRAN"}
                  </dt>
                  <dd className="min-w-0 font-mono font-bold text-slate-800 tabular-nums sm:text-right">
                    {attachmentCount} {isEn ? "file(s)" : "berkas"}
                  </dd>
                </div>
              )}

              <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5">
                <dt className="shrink-0 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  STATUS
                </dt>
                <dd className="inline-flex min-w-0 items-center gap-2 font-bold break-words text-slate-800 sm:justify-end">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${isComplaint ? "bg-sky-600" : "bg-emerald-500"}`}
                    aria-hidden="true"
                  />
                  <span>{statusValue}</span>
                </dd>
              </div>
            </dl>
          </div>

          {/* Notice Kerahasiaan Khusus Keluhan */}
          {isComplaint && (
            <div
              className="flex items-start gap-2.5 rounded-xl border border-sky-200/70 bg-sky-50/70 px-4 py-3 text-left"
              role="note"
            >
              <svg
                className="mt-0.5 h-4 w-4 shrink-0 text-sky-600"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
                />
              </svg>
              <p className="min-w-0 text-xs leading-relaxed break-words text-slate-600">
                {isEn
                  ? `Your report is kept strictly confidential and is used solely for internal follow-up and improving ${COMPANY_NAME} service quality.`
                  : `Kerahasiaan laporan Anda kami jaga sepenuhnya dan hanya digunakan secara internal untuk menindaklanjuti kendala serta meningkatkan kualitas layanan ${COMPANY_NAME}.`}
              </p>
            </div>
          )}

          {/* Tombol Aksi Bertumpuk */}
          <div className="space-y-2.5 pt-1">
            <Link
              href={gatewayHref}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2E3192] px-5 py-3.5 text-sm font-extrabold text-white shadow-sm shadow-[#2E3192]/20 transition-all hover:bg-[#232578] active:scale-[0.99]"
            >
              <svg
                className="h-4 w-4 shrink-0"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
                />
              </svg>
              <span>{isEn ? "Back to Home" : "Kembali ke Beranda"}</span>
            </Link>

            {onReset && (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-bold text-slate-700 transition-all hover:bg-slate-50 active:scale-[0.99]"
              >
                <span>
                  {isComplaint
                    ? isEn
                      ? "+ Submit Another Complaint"
                      : "+ Kirim Keluhan Lain"
                    : isEn
                      ? "+ Fill Another Survey Category"
                      : "+ Isi Kategori Survei Lain"}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Banner Interaktif SMAP ISO 37001 di Dalam Footer Kartu */}
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 pt-3 pb-4 sm:px-6">
          <a
            href={smapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-blue-200/80 bg-white px-3 py-2 shadow-2xs transition-all duration-200 hover:border-[#2E3192]/55 hover:bg-blue-50/60 hover:shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2E3192] focus-visible:ring-offset-1 active:scale-[0.99]"
          >
            <span className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2E3192]/10 text-[#2E3192] transition-colors duration-200 group-hover:bg-[#2E3192] group-hover:text-white">
                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 3l7 4v5c0 4.5-3 8.2-7 9-4-.8-7-4.5-7-9V7l7-4z"
                  />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 12.2l1.8 1.8 3.4-3.8" />
                </svg>
              </span>

              <span className="min-w-0 flex-1 text-left">
                <span className="block text-[10px] leading-tight font-extrabold tracking-wider text-[#2E3192] uppercase">
                  {isEn ? "ABMS • ISO 37001" : "SMAP • ISO 37001"}
                </span>
                <span className="block text-xs leading-snug font-bold text-slate-800 underline-offset-2 transition-colors group-hover:text-[#2E3192] group-hover:underline">
                  {isEn
                    ? "Anti-Bribery Management System (SMAP)"
                    : "Sistem Manajemen Anti Penyuapan"}
                </span>
                <span className="mt-0.5 block text-[11px] leading-tight text-slate-500">
                  {isEn
                    ? `${COMPANY_NAME} integrity commitment`
                    : `Komitmen integritas ${COMPANY_NAME}`}
                </span>
              </span>
            </span>

            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#2E3192]/20 bg-[#2E3192]/10 px-2.5 py-1 text-[11px] font-extrabold text-[#2E3192] transition-colors duration-200 group-hover:bg-[#2E3192] group-hover:text-white">
              <span>{isEn ? "Learn More" : "Lihat Info"}</span>
              <svg
                className="h-3 w-3 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 17L17 7M9 7h8v8" />
              </svg>
            </span>
          </a>
        </div>
      </div>
    </section>
  );
}
