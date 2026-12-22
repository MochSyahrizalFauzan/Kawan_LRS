import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { COMPANY_NAME, type QrResolveErrorCode, type QrResolveResponse } from "@kawan-lrs/shared";

interface ResolveErrorPayload {
  readonly error?: QrResolveErrorCode | string;
  readonly message?: string;
  readonly details?: {
    readonly qrCodeLabel?: string;
    readonly revokedAtWib?: string;
    readonly revokedReason?: string | null;
    readonly expiresAtWib?: string;
    readonly projectName?: string | null;
  };
}

function getBlockedCopy(code: string, isEn: boolean): { badge: string; title: string; subtitle: string } {
  switch (code) {
    case "QR_REVOKED":
      return isEn
        ? {
            badge: "Access Restricted",
            title: "This Survey QR Link Has Been Deactivated",
            subtitle: `This survey link or QR Code has been revoked by an administrator of ${COMPANY_NAME}.`,
          }
        : {
            badge: "Akses Tautan Dibatasi",
            title: "Tautan QR Survei Ini Telah Dinonaktifkan",
            subtitle: `Tautan atau QR Code survei ini telah dicabut oleh administrator ${COMPANY_NAME}.`,
          };
    case "QR_EXPIRED":
      return isEn
        ? {
            badge: "Access Restricted",
            title: "This Survey QR Link Has Expired",
            subtitle: `The validity period of this QR Code has ended (WIB). Please contact your project PIC or continue via the general portal.`,
          }
        : {
            badge: "Akses Tautan Dibatasi",
            title: "Tautan Survei Tidak Berlaku",
            subtitle: `Tautan atau QR Code survei ini telah kedaluwarsa (WIB). Silakan hubungi PIC proyek atau lanjutkan melalui portal umum.`,
          };
    case "PROJECT_INACTIVE":
      return isEn
        ? {
            badge: "Project Closed",
            title: "The Associated Project Is No Longer Active",
            subtitle: `This project has been marked completed or archived. You may still reach ${COMPANY_NAME} via the general portal.`,
          }
        : {
            badge: "Proyek Tidak Aktif",
            title: "Proyek Terkait Sudah Selesai atau Diarsipkan",
            subtitle: `Proyek yang terhubung dengan QR ini sudah tidak aktif. Anda tetap dapat menghubungi ${COMPANY_NAME} melalui portal umum.`,
          };
    default:
      return isEn
        ? {
            badge: "Access Restricted",
            title: "Survey QR Code Not Recognized",
            subtitle:
              "The short link you scanned could not be found or has been removed. Please use the general portal or complaint center below.",
          }
        : {
            badge: "Akses Tautan Dibatasi",
            title: "Kode QR Tidak Dikenali",
            subtitle:
              "Tautan pendek yang Anda pindai tidak ditemukan atau telah dihapus. Silakan lanjutkan melalui portal umum atau pusat keluhan di bawah ini.",
          };
  }
}

export default async function QrShortLinkPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const { code } = await params;
  const sp = await searchParams;
  const isEn = sp.lang === "en";

  const internalApiUrl = (
    process.env.INTERNAL_API_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    "http://localhost:4000"
  ).replace(/\/+$/, "");

  const incomingHeaders = await headers();
  const userAgent = incomingHeaders.get("user-agent") ?? "";
  const forwardedFor = incomingHeaders.get("x-forwarded-for") ?? "";

  let errorCode = "QR_NOT_FOUND";
  let errorPayload: ResolveErrorPayload | null = null;
  let redirectTarget: string | null = null;

  try {
    const response = await fetch(
      `${internalApiUrl}/api/qr-links/resolve/${encodeURIComponent(code)}`,
      {
        method: "GET",
        cache: "no-store",
        headers: {
          ...(userAgent ? { "user-agent": userAgent } : {}),
          ...(forwardedFor ? { "x-forwarded-for": forwardedFor } : {}),
        },
      },
    );

    if (response.ok) {
      const data = (await response.json()) as QrResolveResponse;
      if (data.valid && data.redirectPath) {
        redirectTarget = data.redirectPath;
      }
    } else {
      errorPayload = (await response.json().catch(() => null)) as ResolveErrorPayload | null;
      errorCode = errorPayload?.error ?? (response.status === 410 ? "QR_EXPIRED" : "QR_NOT_FOUND");
    }
  } catch {
    errorCode = "SERVICE_UNAVAILABLE";
  }

  // Wajib panggil redirect() di luar blok try/catch karena Next.js melempar NEXT_REDIRECT
  if (redirectTarget) {
    redirect(redirectTarget);
  }

  const copy = getBlockedCopy(errorCode, isEn);

  /* Gaya qr-access-blocked-panel dari legacy-laravel/resources/views/clients/form.blade.php */
  return (
    <section
      role="alert"
      className="mx-auto my-4 max-w-2xl space-y-5 rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-[0_10px_35px_-10px_rgba(190,18,60,0.16)] sm:my-8 sm:p-10"
    >
      <div
        className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-600 shadow-xs"
        aria-hidden="true"
      >
        <svg className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 9v2m0 4h.01M10.29 3.86l-7.5 13A1 1 0 003.65 18h16.7a1 1 0 00.86-1.5l-7.5-13a1 1 0 00-1.72 0z"
          />
        </svg>
      </div>

      <div className="space-y-2">
        <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-[11px] font-extrabold tracking-wider text-rose-700 uppercase">
          {copy.badge}
        </span>

        <h1 className="text-xl font-black tracking-tight text-slate-800 sm:text-2xl">{copy.title}</h1>

        <p className="mx-auto max-w-xl text-xs leading-relaxed text-slate-600 sm:text-sm">
          {copy.subtitle}
        </p>

        <p className="text-xs leading-relaxed text-slate-500">
          {isEn
            ? "This access control supports document governance and process integrity in compliance with ISO 9001 and SMAP ISO 37001."
            : "Pembatasan akses ini mendukung pengendalian dokumen dan integritas proses sesuai ISO 9001 dan SMAP ISO 37001."}
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 text-left text-xs text-slate-600">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-slate-500">{isEn ? "Short Code" : "Kode Tautan"}</span>
          <code className="font-mono font-bold text-slate-800">/q/{code}</code>
        </div>
        {errorPayload?.details?.expiresAtWib && (
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-500">{isEn ? "Expired At" : "Berakhir Pada"}</span>
            <span className="font-mono font-semibold text-slate-800">{errorPayload.details.expiresAtWib}</span>
          </div>
        )}
        {errorPayload?.details?.revokedAtWib && (
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-500">{isEn ? "Deactivated At" : "Dinonaktifkan"}</span>
            <span className="font-mono font-semibold text-slate-800">{errorPayload.details.revokedAtWib}</span>
          </div>
        )}
        {errorPayload?.details?.revokedReason && (
          <div className="mt-2 border-t border-slate-200 pt-2">
            <span className="block font-semibold text-slate-500">{isEn ? "Reason" : "Catatan"}</span>
            <p className="mt-0.5 text-slate-800">{errorPayload.details.revokedReason}</p>
          </div>
        )}
      </div>

      <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row">
        <Link
          href={isEn ? "/keluhan?lang=en" : "/keluhan"}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#003B73] px-5 py-3 text-xs font-extrabold text-white shadow-sm transition-all hover:bg-[#002B54] sm:w-auto sm:text-sm"
        >
          <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24" aria-hidden="true">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
            />
          </svg>
          <span>{isEn ? "Submit via Complaint Center" : "Sampaikan via Pusat Keluhan (/keluhan)"}</span>
        </Link>

        <Link
          href={isEn ? "/?lang=en" : "/"}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs font-extrabold text-slate-700 transition-all hover:bg-slate-50 sm:w-auto sm:text-sm"
        >
          <span>{isEn ? "Back to Service Gateway" : "Kembali ke Portal Umum"}</span>
        </Link>
      </div>
    </section>
  );
}
