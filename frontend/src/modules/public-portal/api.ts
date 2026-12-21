import type {
  PublicContextResponse,
  SubmitPublicComplaintResponse,
  SubmitPublicSurveyInput,
  SubmitPublicSurveyResponse,
} from "@kawan-lrs/shared";
import { apiFetch } from "@/lib/api-client";

const DEFAULT_API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

/**
 * Mengambil konteks publik (daftar proyek aktif + konteks QR read-only TANPA menambah openCount).
 * Tetap mem-parse payload walau status 404/410 agar UI bisa menampilkan pesan blokir QR yang rapi.
 */
export async function fetchPublicContext(qrShortCode?: string | null): Promise<PublicContextResponse> {
  const qs = qrShortCode ? `?qr=${encodeURIComponent(qrShortCode)}` : "";
  const response = await fetch(`${DEFAULT_API_URL}/api/public/context${qs}`, {
    method: "GET",
    cache: "no-store",
  });

  if (response.ok || response.status === 404 || response.status === 410) {
    return (await response.json()) as PublicContextResponse;
  }

  throw new Error(`Gagal memuat konteks portal publik (HTTP ${response.status}).`);
}

export function submitPublicSurvey(
  payload: SubmitPublicSurveyInput,
  idempotencyKey: string,
): Promise<SubmitPublicSurveyResponse> {
  return apiFetch<SubmitPublicSurveyResponse>("/api/public/surveys", {
    method: "POST",
    body: JSON.stringify(payload),
    idempotencyKey,
    skipAuthRefresh: true,
  });
}

export function submitPublicComplaint(
  formData: FormData,
  idempotencyKey: string,
): Promise<SubmitPublicComplaintResponse> {
  return apiFetch<SubmitPublicComplaintResponse>("/api/public/complaints", {
    method: "POST",
    body: formData,
    idempotencyKey,
    skipAuthRefresh: true,
  });
}
