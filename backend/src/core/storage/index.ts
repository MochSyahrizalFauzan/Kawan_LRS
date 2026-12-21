/**
 * CORE-04: Isolated Object Storage (RustFS / S3)
 * - Validasi MIME + magic bytes (HANYA JPG, PNG, PDF), maks. 5 MB/file & maks. 3 file
 * - Pemrosesan gambar dengan Sharp (strip EXIF/GPS, resize <= 2048px, kompresi, SHA-256)
 * - Adapter S3/RustFS (`forcePathStyle: true`) dengan key UUID acak & Pre-signed URL attachment
 */
export const CORE_STORAGE_NAME = "CORE-04:storage" as const;

export * from "./validation.js";
export * from "./image-processor.js";
export * from "./s3-adapter.js";
