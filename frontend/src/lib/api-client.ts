const DEFAULT_API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export interface ApiRequestOptions extends RequestInit {
  idempotencyKey?: string;
  skipAuthRefresh?: boolean;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let activeRefreshPromise: Promise<boolean> | null = null;

/**
 * Menjalankan refresh token secara single-flight agar beberapa request 401 serentak
 * hanya memicu 1 kali `POST /api/auth/refresh` (mencegah false positive token reuse).
 */
async function tryRefreshSession(): Promise<boolean> {
  if (!activeRefreshPromise) {
    activeRefreshPromise = (async () => {
      try {
        const res = await fetch(`${DEFAULT_API_URL}/api/auth/refresh`, {
          method: "POST",
          credentials: "include",
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        activeRefreshPromise = null;
      }
    })();
  }
  return activeRefreshPromise;
}

function shouldAttemptRefresh(path: string, skipAuthRefresh?: boolean): boolean {
  if (skipAuthRefresh) return false;
  return !path.startsWith("/api/auth/login") && !path.startsWith("/api/auth/refresh") && !path.startsWith("/api/auth/logout");
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as {
      error?: string;
      message?: string;
      issues?: unknown;
    };
    return new ApiError(
      response.status,
      data.error ?? `HTTP_${response.status}`,
      data.message ?? `Permintaan gagal dengan status ${response.status}.`,
      data.issues,
    );
  } catch {
    return new ApiError(
      response.status,
      `HTTP_${response.status}`,
      `Permintaan gagal dengan status ${response.status}.`,
    );
  }
}

/**
 * HTTP Client terpusat untuk komunikasi Frontend -> Express Backend.
 * - Mengirim cookie sesi (`credentials: "include"`)
 * - Mendukung header `Idempotency-Key` wajib untuk submit publik
 * - Auto-refresh token (1x retry single-flight) saat menerima HTTP 401
 */
export async function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { idempotencyKey, skipAuthRefresh, headers, ...rest } = options;

  const execute = async (): Promise<Response> => {
    const mergedHeaders = new Headers(headers);
    if (!mergedHeaders.has("Content-Type") && !(rest.body instanceof FormData)) {
      mergedHeaders.set("Content-Type", "application/json");
    }
    if (idempotencyKey) {
      mergedHeaders.set("Idempotency-Key", idempotencyKey);
    }

    return fetch(`${DEFAULT_API_URL}${path}`, {
      ...rest,
      headers: mergedHeaders,
      credentials: "include",
    });
  };

  let response = await execute();

  if (response.status === 401 && shouldAttemptRefresh(path, skipAuthRefresh)) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      response = await execute();
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function extractFilenameFromHeader(headerValue: string | null, fallback: string): string {
  if (!headerValue) return fallback;
  const match = /filename\*?=(?:UTF-8''|")?([^";\r\n]+)"?/i.exec(headerValue);
  if (!match || !match[1]) return fallback;
  try {
    return decodeURIComponent(match[1].trim());
  } catch {
    return match[1].trim();
  }
}

/**
 * Mengunduh berkas biner (CSV / Excel) dengan cookie sesi + auto-refresh 1x
 * dan membaca nama berkas dari header `Content-Disposition` server.
 */
export async function apiDownloadFile(path: string, fallbackFilename: string): Promise<void> {
  const execute = () =>
    fetch(`${DEFAULT_API_URL}${path}`, {
      method: "GET",
      credentials: "include",
    });

  let response = await execute();
  if (response.status === 401) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      response = await execute();
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const blob = await response.blob();
  const fileName = extractFilenameFromHeader(response.headers.get("content-disposition"), fallbackFilename);

  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Mengambil respons teks (mis. SVG vektor QR) dengan cookie sesi + auto-refresh 1x.
 */
export async function apiFetchText(path: string): Promise<string> {
  const execute = () =>
    fetch(`${DEFAULT_API_URL}${path}`, {
      method: "GET",
      credentials: "include",
    });

  let response = await execute();
  if (response.status === 401) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      response = await execute();
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return response.text();
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `kawan-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
