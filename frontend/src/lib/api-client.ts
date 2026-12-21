const DEFAULT_API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export interface ApiRequestOptions extends RequestInit {
  idempotencyKey?: string;
}

/**
 * HTTP Client terpusat untuk komunikasi Frontend -> Express Backend.
 * Mendukung header `Idempotency-Key` wajib untuk submit survei/keluhan publik
 * serta cookie sesi (`credentials: "include"`) untuk Portal Admin.
 */
export async function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { idempotencyKey, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);

  if (!mergedHeaders.has("Content-Type") && !(rest.body instanceof FormData)) {
    mergedHeaders.set("Content-Type", "application/json");
  }

  if (idempotencyKey) {
    mergedHeaders.set("Idempotency-Key", idempotencyKey);
  }

  const response = await fetch(`${DEFAULT_API_URL}${path}`, {
    ...rest,
    headers: mergedHeaders,
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`);
  }

  return (await response.json()) as T;
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `kawan-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
