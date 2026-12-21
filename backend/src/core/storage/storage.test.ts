import assert from "node:assert/strict";
import { describe, it } from "node:test";
import sharp from "sharp";
import {
  MAX_ATTACHMENT_BYTES,
  StorageSecurityError,
  deleteObject,
  ensureBucketExists,
  getAttachmentDownloadUrl,
  getS3Client,
  getS3StorageConfig,
  processAttachmentBuffer,
  uploadAttachment,
  validateAttachmentBatchCount,
  validateAttachmentFile,
} from "./index.js";

const MINIMAL_PDF_BUFFER = Buffer.from(
  "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n",
  "utf8",
);

async function createSampleJpegWithExif(width = 2400, height = 1200): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 0, g: 59, b: 115 },
    },
  })
    .withMetadata({
      exif: {
        IFD0: {
          Make: "SensitiveCameraBrand",
          Software: "GPS-Tracker-Unit",
        },
      },
    })
    .jpeg({ quality: 90 })
    .toBuffer();
}

describe("CORE-04 — Server-Side File Security Validation & Sharp EXIF Stripping", () => {
  it("rejects spoofed scripts/SVG disguised as .jpg, forbidden extensions, oversized files (>5MB), and >3 files", async () => {
    // 1. SVG menyamar jadi .jpg (magic bytes tidak cocok JPEG)
    const fakeSvgAsJpg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><title>spoofed</title></svg>');
    assert.throws(
      () => validateAttachmentFile({ buffer: fakeSvgAsJpg, originalName: "bukti.jpg", declaredMimeType: "image/jpeg" }),
      (err: unknown) => err instanceof StorageSecurityError && err.code === "INVALID_FILE_SIGNATURE",
    );

    // 2. Plaintext script menyamar jadi .png (magic bytes tidak cocok PNG)
    const fakeScriptAsPng = Buffer.from("#!/bin/sh\necho spoofed-png\n");
    assert.throws(
      () => validateAttachmentFile({ buffer: fakeScriptAsPng, originalName: "script.png", declaredMimeType: "image/png" }),
      (err: unknown) => err instanceof StorageSecurityError && err.code === "INVALID_FILE_SIGNATURE",
    );

    // 3. Ekstensi berbahaya (.php / .svg / .exe) walau berisi magic bytes JPEG asli
    const realSmallJpg = await createSampleJpegWithExif(64, 64);
    assert.throws(
      () => validateAttachmentFile({ buffer: realSmallJpg, originalName: "handler.php", declaredMimeType: "image/jpeg" }),
      (err: unknown) => err instanceof StorageSecurityError && err.code === "FORBIDDEN_FILE_EXTENSION",
    );
    assert.throws(
      () => validateAttachmentFile({ buffer: realSmallJpg, originalName: "vector.svg", declaredMimeType: "image/jpeg" }),
      (err: unknown) => err instanceof StorageSecurityError && err.code === "FORBIDDEN_FILE_EXTENSION",
    );

    // 4. Ekstensi .pdf tetapi isi biner JPEG (mismatch)
    assert.throws(
      () => validateAttachmentFile({ buffer: realSmallJpg, originalName: "fake.pdf", declaredMimeType: "image/jpeg" }),
      (err: unknown) => err instanceof StorageSecurityError && err.code === "EXTENSION_SIGNATURE_MISMATCH",
    );

    // 5. Batas ukuran > 5 MB
    const oversized = Buffer.alloc(MAX_ATTACHMENT_BYTES + 1, 0xff);
    assert.throws(
      () => validateAttachmentFile({ buffer: oversized, originalName: "huge.jpg", declaredMimeType: "image/jpeg" }),
      (err: unknown) => err instanceof StorageSecurityError && err.statusCode === 413 && err.code === "ATTACHMENT_TOO_LARGE",
    );

    // 6. Batas jumlah > 3 berkas
    assert.throws(
      () => validateAttachmentBatchCount(4),
      (err: unknown) => err instanceof StorageSecurityError && err.code === "TOO_MANY_ATTACHMENTS",
    );
    assert.doesNotThrow(() => validateAttachmentBatchCount(3));
  });

  it("strips EXIF/GPS metadata, resizes images to <= 2048px, and computes SHA-256 via Sharp", async () => {
    const rawWithExif = await createSampleJpegWithExif(2400, 1200);
    const beforeMeta = await sharp(rawWithExif).metadata();
    assert.ok(beforeMeta.exif && beforeMeta.exif.length > 0, "Input uji harus memiliki metadata EXIF");

    const validated = validateAttachmentFile({
      buffer: rawWithExif,
      originalName: "../../foto lokasi & sinyal!.JPG",
      declaredMimeType: "image/jpeg",
    });
    assert.equal(validated.detectedMimeType, "image/jpeg");
    assert.equal(validated.extension, "jpg");
    assert.equal(validated.safeOriginalName, "foto_lokasi_sinyal.jpg");

    const processed = await processAttachmentBuffer(rawWithExif, validated.detectedMimeType);
    const afterMeta = await sharp(processed.buffer).metadata();

    assert.equal(afterMeta.exif, undefined, "Seluruh metadata EXIF/GPS wajib dibersihkan");
    assert.ok((afterMeta.width ?? 0) <= 2048, "Lebar gambar wajib dibatasi <= 2048px");
    assert.ok((afterMeta.height ?? 0) <= 2048, "Tinggi gambar wajib dibatasi <= 2048px");
    assert.equal(processed.sha256Checksum.length, 64);
  });
});

describe("CORE-04 — Live RustFS S3 Integration (Upload, Pre-signed Attachment URL & Delete)", () => {
  it("uploads JPG & PDF to RustFS, generates Content-Disposition: attachment Pre-signed URL, and cleans up", async (t) => {
    const config = getS3StorageConfig();
    const client = getS3Client();

    try {
      await ensureBucketExists(config.bucket, client);
    } catch {
      t.skip(`RustFS (${config.endpoint}) tidak dapat dijangkau; melewati live S3 integration test.`);
      return;
    }

    const uploadedKeys: string[] = [];

    try {
      const sampleJpg = await createSampleJpegWithExif(400, 300);

      // 1. Upload JPG
      const jpgResult = await uploadAttachment(
        {
          buffer: sampleJpg,
          originalName: "Bukti Kerusakan Sinyal.jpg",
          declaredMimeType: "image/jpeg",
        },
        { bucket: config.bucket, client },
      );
      uploadedKeys.push(jpgResult.objectKey);

      assert.match(jpgResult.objectKey, /^complaints\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.jpg$/);
      assert.equal(jpgResult.mimeType, "image/jpeg");
      assert.equal(jpgResult.originalName, "Bukti_Kerusakan_Sinyal.jpg");

      // 2. Upload PDF
      const pdfResult = await uploadAttachment(
        {
          buffer: MINIMAL_PDF_BUFFER,
          originalName: "Laporan Insiden.pdf",
          declaredMimeType: "application/pdf",
        },
        { bucket: config.bucket, client },
      );
      uploadedKeys.push(pdfResult.objectKey);
      assert.match(pdfResult.objectKey, /^complaints\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/);

      // 3. Pre-signed Download URL dengan Content-Disposition: attachment
      const downloadUrl = await getAttachmentDownloadUrl(
        {
          objectKey: pdfResult.objectKey,
          originalName: pdfResult.originalName,
          bucket: config.bucket,
          expiresInSeconds: 120,
        },
        client,
      );

      assert.ok(downloadUrl.includes("response-content-disposition"));
      const response = await fetch(downloadUrl);
      assert.equal(response.status, 200);

      const contentDisposition = response.headers.get("content-disposition") ?? "";
      assert.ok(
        contentDisposition.toLowerCase().includes("attachment"),
        `Header Content-Disposition wajib memaksa attachment, aktual: "${contentDisposition}"`,
      );
      assert.ok(contentDisposition.includes("Laporan_Insiden.pdf"));

      const downloadedBytes = Buffer.from(await response.arrayBuffer());
      assert.deepEqual(downloadedBytes, MINIMAL_PDF_BUFFER);
    } finally {
      for (const key of uploadedKeys) {
        await deleteObject(key, { bucket: config.bucket, client }).catch(() => undefined);
      }
    }
  });
});
