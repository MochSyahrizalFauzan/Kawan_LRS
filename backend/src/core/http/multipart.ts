import type { NextFunction, Request, Response } from "express";

export interface ParsedMultipartFile {
  readonly fieldName: string;
  readonly buffer: Buffer;
  readonly originalName: string;
  readonly declaredMimeType: string | null;
}

export interface MultipartRequest extends Request {
  uploadedFiles?: ParsedMultipartFile[];
}

export const DEFAULT_MAX_MULTIPART_BYTES = 18 * 1024 * 1024;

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
 * Parser `multipart/form-data` lintas modul (zero external dependencies) berbasis
 * Web Fetch `Request.prototype.formData()` native Node.js 26.
 * Dipakai oleh MOD-01 (lampiran keluhan, 18 MB) dan MOD-03 (impor Excel/CSV, 15 MB).
 */
export function parseOptionalMultipart(maxBytes = DEFAULT_MAX_MULTIPART_BYTES) {
  const maxMb = Math.round(maxBytes / (1024 * 1024));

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
        message: `Total ukuran data dan berkas melebihi batas maksimal ${maxMb} MB.`,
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
      const files: ParsedMultipartFile[] = [];

      for (const [key, value] of formData.entries()) {
        if (typeof value === "string") {
          fields[key] = value;
        } else {
          const arrayBuf = await value.arrayBuffer();
          files.push({
            fieldName: key,
            buffer: Buffer.from(arrayBuf),
            originalName: value.name || "berkas",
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
          message: `Total ukuran data dan berkas melebihi batas maksimal ${maxMb} MB.`,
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
