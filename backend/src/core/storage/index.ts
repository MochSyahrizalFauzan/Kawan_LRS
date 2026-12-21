/**
 * CORE-04: Isolated Object Storage (MinIO / S3)
 * Tanggung jawab:
 * - Validasi MIME + magic bytes (HANYA JPG, PNG, PDF), maks. 5 MB/file & maks. 3 file
 * - Pemrosesan gambar dengan Sharp (strip EXIF & kompresi)
 * - Penyimpanan nama UUID acak ke MinIO/S3 & unduhan Pre-signed URL (Content-Disposition: attachment)
 */
export const CORE_STORAGE_NAME = "CORE-04:storage" as const;

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "application/pdf",
] as const;

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_COMPLAINT = 3;
