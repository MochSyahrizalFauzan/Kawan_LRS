import type { NextFunction, Request, Response } from "express";
import type { AttachmentUploadInput } from "../../core/storage/index.js";

export const MAX_MULTIPART_BODY_BYTES = 18 * 1024 * 1024; // 3 x 5 MB + form overhead

export interface MultipartRequest extends Request {
  uploadedFiles?: AttachmentUploadInput[];
}

function readRawRequestBodyWithLimit(req: Request, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      req.pause();
      reject(err);
    };

    req.on("data", (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        const err = new Error("PAYLOAD_TOO_LARGE");
        err.name = "PayloadTooLargeError";
        fail(err);
        return;
      }
      chunks.push(buf);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    req.on("error", (err) => fail(err));
  });
}

/**
 * Parser `multipart/form-data` zero-dependency berbasis Web Fetch `Request.formData()` native Node.js 26.
 * - Jika `Content-Type` bukan `multipart/form-data`, melewati request apa adanya (mendukung `application/json`).
 * - Menerapkan batas keras 18 MB pada stream sebelum parsing agar terlindung dari memory exhaustion.
 * - Mengisi `req.body` (field teks) dan `req.uploadedFiles` (`AttachmentUploadInput[]`) SEBELUM middleware `CORE-01`.
 */
export function parseOptionalMultipart(maxBytes = MAX_MULTIPART_BODY_BYTES) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const contentType = req.headers["content-type"] ?? "";
    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      (req as MultipartRequest).uploadedFiles = [];
      next();
      return;
    }

    const declaredLen = Number(req.headers["content-length"] ?? 0);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      res.status(413).json({
        error: "PAYLOAD_TOO_LARGE",
        message: "Total ukuran data dan lampiran melebihi batas maksimal 18 MB.",
      });
      return;
    }

    try {
      const rawBuffer = await readRawRequestBodyWithLimit(req, maxBytes);
      const webReq = new globalThis.Request("http://localhost/upload", {
        method: "POST",
        headers: { "content-type": contentType },
        body: new Uint8Array(rawBuffer),
      });

      const formData = await webReq.formData();
      const fields: Record<string, string> = {};
      const files: AttachmentUploadInput[] = [];

      for (const [key, value] of formData.entries()) {
        if (typeof value === "string") {
          fields[key] = value;
        } else {
          const arrayBuf = await value.arrayBuffer();
          files.push({
            buffer: Buffer.from(arrayBuf),
            originalName: value.name || "lampiran",
            declaredMimeType: value.type || null,
          });
        }
      }

      req.body = fields;
      (req as MultipartRequest).uploadedFiles = files;
      next();
    } catch (error) {
      if (error instanceof Error && error.name === "PayloadTooLargeError") {
        res.status(413).json({
          error: "PAYLOAD_TOO_LARGE",
          message: "Total ukuran data dan lampiran melebihi batas maksimal 18 MB.",
        });
        return;
      }
      res.status(400).json({
        error: "INVALID_MULTIPART_BODY",
        message: "Format multipart/form-data tidak valid.",
      });
    }
  };
}
