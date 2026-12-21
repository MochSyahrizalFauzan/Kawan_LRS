import { headers } from "next/headers";
import Image from "next/image";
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
            badge: "QR Link Revoked",
            title: "This Survey QR Link Has Been Deactivated",
            subtitle:
              "This QR link was deactivated by the administrator. You may still submit feedback or complaints via the general portal below.",
          }
        : {
            badge: "Tautan QR Dicabut",
            title: "Tautan QR Survei Ini Telah Dinonaktifkan",
            subtitle:
              "Tautan QR ini telah dicabut oleh administrator. Anda tetap dapat menyampaikan survei atau keluhan melalui portal umum di bawah ini.",
          };
    case "QR_EXPIRED":
      return isEn
        ? {
            badge: "QR Link Expired",
            title: "This Survey QR Link Has Expired",
            subtitle:
              "The validity period of this QR code has ended (WIB). Please contact your project PIC or continue via the general portal.",
          }
        : {
            badge: "Tautan QR Kedaluwarsa",
            title: "Masa Berlaku Tautan QR Telah Berakhir",
            subtitle:
              "Batas waktu akses QR Code ini telah berakhir (WIB). Silakan hubungi PIC proyek atau lanjutkan melalui portal umum.",
          };
    case "PROJECT_INACTIVE":
      return isEn
        ? {
            badge: "Project Closed",
            title: "The Associated Project Is No Longer Active",
            subtitle:
              "This project has been marked completed or archived. You may still reach PT Len Railway Systems via the general portal.",
          }
        : {
            badge: "Proyek Tidak Aktif",
            title: "Proyek Terkait Sudah Selesai atau Diarsipkan",
            subtitle:
              "Proyek yang terhubung dengan QR ini sudah tidak aktif. Anda tetap dapat menghubungi PT Len Railway Systems melalui portal umum.",
          };
    default:
      return isEn
        ? {
            badge: "QR Link Not Found",
            title: "Survey QR Code Not Recognized",
            subtitle:
              "The short link you scanned could not be found or has been removed. Please use the general portal below.",
          }
        : {
            badge: "Tautan QR Tidak Ditemukan",
            title: "Kode QR Tidak Dikenali",
            subtitle:
              "Tautan pendek yang Anda pindai tidak ditemukan atau telah dihapus. Silakan lanjutkan melalui portal umum di bawah ini.",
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

  return (
    <section className="mx-auto max-w-xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <div className="h-1.5 w-full bg-gradient-to-r from-[#003B73] via-sky-500 to-[#D32F2F]" aria-hidden="true" />

      <div className="space-y-5 p-6 text-center sm:p-8">
        <div className="flex flex-col items-center">
          <Image
            src="/images/logo.png"
            alt={COMPANY_NAME}
            width={120}
            height={52}
            className="h-10 w-auto object-contain"
          />
          <span className="mt-3 inline-flex rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-extrabold text-rose-800">
            {copy.badge}
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            {copy.title}
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">{copy.subtitle}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left text-xs text-slate-600">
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

        <div className="flex flex-col items-center justify-center gap-2.5 sm:flex-row">
          <Link
            href="/"
            className="kawan-btn-primary inline-flex w-full items-center justify-center rounded-xl px-5 py-2.5 text-sm font-bold text-white sm:w-auto"
          >
            {isEn ? "Go to General Portal" : "Kembali ke Portal Umum"}
          </Link>
          <Link
            href={isEn ? `/q/${encodeURIComponent(code)}` : `/q/${encodeURIComponent(code)}?lang=en`}
            className="inline-flex w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:w-auto"
          >
            {isEn ? "Lihat dalam Bahasa Indonesia" : "View in English"}
          </Link>
        </div>

        <p className="border-t border-slate-100 pt-4 text-[11px] text-slate-400">
          KAWAN LRS • {COMPANY_NAME}
        </p>
      </div>
    </section>
  );
}
