import path from "node:path";

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "application/pdf",
] as const;

export type AllowedAttachmentMimeType = (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number];

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_COMPLAINT = 3;

export class StorageSecurityError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "StorageSecurityError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

const FORBIDDEN_EXTENSIONS = new Set([
  ".php",
  ".phtml",
  ".php5",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".jsx",
  ".tsx",
  ".svg",
  ".svgz",
  ".html",
  ".htm",
  ".xhtml",
  ".xml",
  ".exe",
  ".dll",
  ".msi",
  ".bat",
  ".cmd",
  ".sh",
  ".ps1",
  ".vbs",
  ".jar",
  ".docm",
  ".xlsm",
  ".pptm",
]);

const EXTENSION_TO_MIME: Readonly<Record<string, AllowedAttachmentMimeType>> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".pdf": "application/pdf",
};

const MIME_TO_CANONICAL_EXT: Readonly<Record<AllowedAttachmentMimeType, "jpg" | "png" | "pdf">> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};

/**
 * Inspeksi magic bytes langsung dari `Buffer` (server-side):
 * - JPEG: `FF D8 FF`
 * - PNG : `89 50 4E 47 0D 0A 1A 0A`
 * - PDF : `25 50 44 46 2D` (`%PDF-`)
 */
export function detectMagicMimeType(buffer: Buffer): AllowedAttachmentMimeType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return "application/pdf";
  }

  return null;
}

function normalizeDeclaredMime(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.split(";")[0].trim().toLowerCase();
  if (cleaned === "image/jpg") return "image/jpeg";
  return cleaned || null;
}

/**
 * Menyanitasi nama berkas asli agar aman dipakai di database dan header
 * `Content-Disposition: attachment; filename="..."`.
 */
export function sanitizeOriginalFilename(originalName: string, canonicalExt: "jpg" | "png" | "pdf"): string {
  const baseName = path.basename(originalName || "").replace(/[\r\n\t\0"/\\;]+/g, "_");
  const rawStem = baseName.replace(/\.[^.]+$/, "");
  const safeStem = rawStem
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_.-]+|[_.-]+$/g, "")
    .slice(0, 100);

  return `${safeStem || "lampiran"}.${canonicalExt}`;
}

export interface AttachmentUploadInput {
  readonly buffer: Buffer;
  readonly originalName: string;
  readonly declaredMimeType?: string | null;
}

export interface ValidatedAttachmentMeta {
  readonly detectedMimeType: AllowedAttachmentMimeType;
  readonly extension: "jpg" | "png" | "pdf";
  readonly safeOriginalName: string;
}

export function validateAttachmentBatchCount(count: number): void {
  if (count > MAX_ATTACHMENTS_PER_COMPLAINT) {
    throw new StorageSecurityError(
      400,
      "TOO_MANY_ATTACHMENTS",
      `Maksimal ${MAX_ATTACHMENTS_PER_COMPLAINT} berkas lampiran per pengiriman keluhan.`,
    );
  }
}

/**
 * Validasi keamanan ketat berkas unggahan (MIME + magic bytes + ekstensi + batas 5 MB).
 */
export function validateAttachmentFile(input: AttachmentUploadInput): ValidatedAttachmentMeta {
  if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
    throw new StorageSecurityError(400, "EMPTY_ATTACHMENT", "Berkas lampiran tidak boleh kosong.");
  }

  if (input.buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new StorageSecurityError(
      413,
      "ATTACHMENT_TOO_LARGE",
      `Ukuran berkas melebihi batas maksimal ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB.`,
    );
  }

  const lowerExt = path.extname(input.originalName || "").trim().toLowerCase();
  if (lowerExt && FORBIDDEN_EXTENSIONS.has(lowerExt)) {
    throw new StorageSecurityError(
      415,
      "FORBIDDEN_FILE_EXTENSION",
      `Ekstensi berkas "${lowerExt}" ditolak demi keamanan sistem.`,
    );
  }

  const detectedMime = detectMagicMimeType(input.buffer);
  if (!detectedMime) {
    throw new StorageSecurityError(
      415,
      "INVALID_FILE_SIGNATURE",
      "Format berkas tidak valid atau tidak diizinkan. Hanya JPG, PNG, dan PDF asli yang diperbolehkan.",
    );
  }

  const declaredMime = normalizeDeclaredMime(input.declaredMimeType);
  if (declaredMime && declaredMime !== detectedMime) {
    throw new StorageSecurityError(
      415,
      "MIME_SIGNATURE_MISMATCH",
      `Tipe MIME "${declaredMime}" tidak cocok dengan konten asli berkas (${detectedMime}).`,
    );
  }

  if (lowerExt) {
    const extExpectedMime = EXTENSION_TO_MIME[lowerExt];
    if (!extExpectedMime || extExpectedMime !== detectedMime) {
      throw new StorageSecurityError(
        415,
        "EXTENSION_SIGNATURE_MISMATCH",
        `Ekstensi "${lowerExt}" tidak sesuai dengan tanda tangan biner berkas (${detectedMime}).`,
      );
    }
  }

  const extension = MIME_TO_CANONICAL_EXT[detectedMime];
  const safeOriginalName = sanitizeOriginalFilename(input.originalName, extension);

  return {
    detectedMimeType: detectedMime,
    extension,
    safeOriginalName,
  };
}
