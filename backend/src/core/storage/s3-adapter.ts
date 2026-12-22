import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import dotenv from "dotenv";
import { getWibTimestampParts } from "../auth-security/index.js";
import { processAttachmentBuffer } from "./image-processor.js";
import {
  sanitizeOriginalFilename,
  validateAttachmentBatchCount,
  validateAttachmentFile,
  type AllowedAttachmentMimeType,
  type AttachmentUploadInput,
} from "./validation.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
for (const candidate of [
  path.resolve(process.cwd(), ".env"),
  path.resolve(process.cwd(), "../.env"),
  path.resolve(currentDir, "../../../.env"),
  path.resolve(currentDir, "../../../../.env"),
  path.resolve(currentDir, "../../../../../.env"),
]) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate, override: false });
  }
}

export interface S3StorageConfig {
  readonly endpoint: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly bucket: string;
  readonly forcePathStyle: boolean;
}

export function getS3StorageConfig(env: NodeJS.ProcessEnv = process.env): S3StorageConfig {
  return {
    endpoint: (env.S3_ENDPOINT ?? "http://localhost:9000").trim() || "http://localhost:9000",
    region: (env.S3_REGION ?? "ap-southeast-3").trim() || "ap-southeast-3",
    accessKeyId: (env.S3_ACCESS_KEY ?? "kawan_s3_access").trim(),
    secretAccessKey: (env.S3_SECRET_KEY ?? "kawan_s3_secret_dev_password").trim(),
    bucket: (env.S3_BUCKET ?? "kawan-lrs-complaints").trim() || "kawan-lrs-complaints",
    forcePathStyle: env.S3_FORCE_PATH_STYLE !== "false",
  };
}

const globalForS3 = globalThis as unknown as {
  kawanS3Client?: S3Client;
};

export function createS3Client(config: S3StorageConfig = getS3StorageConfig()): S3Client {
  return new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

export function getS3Client(): S3Client {
  if (!globalForS3.kawanS3Client) {
    globalForS3.kawanS3Client = createS3Client();
  }
  return globalForS3.kawanS3Client;
}

function isBucketAlreadyPresentError(error: unknown): boolean {
  const name = (error as { name?: string })?.name;
  return name === "BucketAlreadyOwnedByYou" || name === "BucketAlreadyExists";
}

async function createBucketWithRegionFallback(bucket: string, client: S3Client): Promise<boolean> {
  try {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    return true;
  } catch (createErr) {
    if (isBucketAlreadyPresentError(createErr)) return true;
    const createName = (createErr as { name?: string })?.name;
    // Kompatibilitas S3 lokal (RustFS/MinIO) saat server default region `us-east-1`
    // sementara env klien memakai region produksi seperti `ap-southeast-3`.
    if (createName !== "InvalidLocationConstraint") throw createErr;

    const fallbackClient = createS3Client({
      ...getS3StorageConfig(),
      region: "us-east-1",
    });
    try {
      await fallbackClient.send(new CreateBucketCommand({ Bucket: bucket }));
      return true;
    } catch (fallbackErr) {
      if (isBucketAlreadyPresentError(fallbackErr)) return true;
      throw fallbackErr;
    }
  }
}

/**
 * Memastikan bucket S3 / RustFS tersedia (idempotent).
 */
export async function ensureBucketExists(
  bucket: string = getS3StorageConfig().bucket,
  client: S3Client = getS3Client(),
): Promise<boolean> {
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    return true;
  } catch (error) {
    const statusCode = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    const errName = (error as { name?: string })?.name;
    if (statusCode === 404 || errName === "NotFound" || errName === "NoSuchBucket") {
      return createBucketWithRegionFallback(bucket, client);
    }
    throw error;
  }
}

/**
 * Membentuk object key UUID acak terisolasi: `complaints/YYYY/MM/<uuid>.<ext>` (WIB).
 */
export function buildComplaintObjectKey(extension: "jpg" | "png" | "pdf", date: Date = new Date()): string {
  const wib = getWibTimestampParts(date);
  const month = String(wib.month).padStart(2, "0");
  return `complaints/${wib.year}/${month}/${randomUUID()}.${extension}`;
}

export interface UploadedAttachmentResult {
  readonly storageBucket: string;
  readonly objectKey: string;
  readonly originalName: string;
  readonly mimeType: AllowedAttachmentMimeType;
  readonly sizeBytes: number;
  readonly sha256Checksum: string;
}

export interface StorageOperationOptions {
  readonly bucket?: string;
  readonly client?: S3Client;
}

/**
 * Pipeline lengkap unggah lampiran keluhan aman ke S3 / RustFS:
 * validasi magic bytes & 5 MB -> strip EXIF & kompres via Sharp -> SHA-256 -> PutObject UUID acak.
 */
export async function uploadAttachment(
  input: AttachmentUploadInput,
  options: StorageOperationOptions = {},
): Promise<UploadedAttachmentResult> {
  const validated = validateAttachmentFile(input);
  const processed = await processAttachmentBuffer(input.buffer, validated.detectedMimeType);

  const config = getS3StorageConfig();
  const bucket = options.bucket ?? config.bucket;
  const client = options.client ?? getS3Client();

  await ensureBucketExists(bucket, client);

  const objectKey = buildComplaintObjectKey(validated.extension);
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: processed.buffer,
      ContentType: processed.mimeType,
      ContentLength: processed.sizeBytes,
      Metadata: {
        sha256: processed.sha256Checksum,
      },
    }),
  );

  return {
    storageBucket: bucket,
    objectKey,
    originalName: validated.safeOriginalName,
    mimeType: processed.mimeType,
    sizeBytes: processed.sizeBytes,
    sha256Checksum: processed.sha256Checksum,
  };
}

/**
 * Validasi batas maksimal 3 berkas sekaligus dan unggah seluruh lampiran keluhan.
 */
export async function uploadComplaintAttachments(
  files: readonly AttachmentUploadInput[],
  options: StorageOperationOptions = {},
): Promise<UploadedAttachmentResult[]> {
  validateAttachmentBatchCount(files.length);
  const results: UploadedAttachmentResult[] = [];
  for (const file of files) {
    results.push(await uploadAttachment(file, options));
  }
  return results;
}

export async function deleteObject(
  objectKey: string,
  options: StorageOperationOptions = {},
): Promise<void> {
  const config = getS3StorageConfig();
  const bucket = options.bucket ?? config.bucket;
  const client = options.client ?? getS3Client();

  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: objectKey,
    }),
  );
}

export interface AttachmentDownloadUrlParams {
  readonly objectKey: string;
  readonly originalName: string;
  readonly bucket?: string;
  readonly expiresInSeconds?: number;
}

/**
 * Menghasilkan Pre-signed URL berumur singkat (default 300 detik)
 * yang memaksa header `Content-Disposition: attachment; filename="<safe-name>"`.
 */
export async function getAttachmentDownloadUrl(
  params: AttachmentDownloadUrlParams,
  client: S3Client = getS3Client(),
): Promise<string> {
  const config = getS3StorageConfig();
  const bucket = params.bucket ?? config.bucket;
  const expiresIn = Math.min(3600, Math.max(30, params.expiresInSeconds ?? 300));

  const extMatch = /\.(jpg|jpeg|png|pdf)$/i.exec(params.objectKey);
  const canonicalExt =
    extMatch && extMatch[1].toLowerCase() === "png"
      ? "png"
      : extMatch && extMatch[1].toLowerCase() === "pdf"
        ? "pdf"
        : "jpg";
  const safeName = sanitizeOriginalFilename(params.originalName, canonicalExt);

  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: params.objectKey,
    ResponseContentDisposition: `attachment; filename="${safeName}"`,
  });

  return getSignedUrl(client, command, { expiresIn });
}
