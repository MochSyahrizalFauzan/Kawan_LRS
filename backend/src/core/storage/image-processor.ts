import { createHash } from "node:crypto";
import sharp from "sharp";
import {
  MAX_ATTACHMENT_BYTES,
  StorageSecurityError,
  type AllowedAttachmentMimeType,
} from "./validation.js";

export const MAX_IMAGE_DIMENSION_PX = 2048 as const;
export const DEFAULT_JPEG_QUALITY = 82 as const;

export interface ProcessedAttachmentBuffer {
  readonly buffer: Buffer;
  readonly mimeType: AllowedAttachmentMimeType;
  readonly sizeBytes: number;
  readonly sha256Checksum: string;
  readonly width?: number;
  readonly height?: number;
}

/**
 * Memproses berkas tervalidasi sebelum disimpan ke S3/RustFS:
 * - Untuk JPG/PNG: `.rotate()` (terapkan orientasi EXIF secara visual lalu buang seluruh metadata EXIF/GPS),
 *   batasi dimensi maksimal 2048px (`withoutEnlargement: true`), dan kompres ukuran secara otomatis.
 * - Untuk PDF: diteruskan utuh setelah lulus validasi magic bytes.
 * - Menghitung `sha256Checksum` (64-char hex) dari buffer final.
 */
export async function processAttachmentBuffer(
  buffer: Buffer,
  mimeType: AllowedAttachmentMimeType,
  options: { maxDimensionPx?: number; jpegQuality?: number } = {},
): Promise<ProcessedAttachmentBuffer> {
  const maxDimensionPx = options.maxDimensionPx ?? MAX_IMAGE_DIMENSION_PX;
  const jpegQuality = options.jpegQuality ?? DEFAULT_JPEG_QUALITY;

  let finalBuffer = buffer;
  let width: number | undefined;
  let height: number | undefined;

  if (mimeType === "image/jpeg" || mimeType === "image/png") {
    try {
      const pipeline = sharp(buffer)
        .rotate()
        .resize({
          width: maxDimensionPx,
          height: maxDimensionPx,
          fit: "inside",
          withoutEnlargement: true,
        });

      const output =
        mimeType === "image/jpeg"
          ? await pipeline.jpeg({ quality: jpegQuality, mozjpeg: true }).toBuffer({ resolveWithObject: true })
          : await pipeline.png({ compressionLevel: 8 }).toBuffer({ resolveWithObject: true });

      finalBuffer = output.data;
      width = output.info.width;
      height = output.info.height;
    } catch {
      throw new StorageSecurityError(
        415,
        "CORRUPT_IMAGE_PAYLOAD",
        "Berkas gambar rusak atau tidak dapat diproses oleh mesin validasi gambar.",
      );
    }
  }

  if (finalBuffer.length > MAX_ATTACHMENT_BYTES) {
    throw new StorageSecurityError(
      413,
      "ATTACHMENT_TOO_LARGE",
      `Ukuran berkas hasil pemrosesan masih melebihi batas maksimal ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB.`,
    );
  }

  const sha256Checksum = createHash("sha256").update(finalBuffer).digest("hex");

  return {
    buffer: finalBuffer,
    mimeType,
    sizeBytes: finalBuffer.length,
    sha256Checksum,
    width,
    height,
  };
}
