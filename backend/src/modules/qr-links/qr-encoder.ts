/**
 * Pure TypeScript ISO/IEC 18004 QR Code Encoder (Byte Mode, Error Correction Level M, Versions 1–10).
 * Zero external dependencies — deterministic, offline-safe, and produces crisp scannable SVG/PNG QR codes.
 */
import {
  buildInterleavedCodewords,
  buildReedSolomonGenerator,
  computeReedSolomonEcc,
  encodeByteDataCodewords,
  selectVersionForByteLength,
} from "./qr-galois.js";
import { buildQrMatrix, type QrMatrixResult } from "./qr-matrix.js";

export { buildReedSolomonGenerator, computeReedSolomonEcc, type QrMatrixResult };

/**
 * Mengenkode string UTF-8 menjadi matriks QR Code ISO/IEC 18004 (ECC Level M).
 */
export function encodeQrMatrix(text: string): QrMatrixResult {
  const utf8Bytes = new TextEncoder().encode(text);
  const spec = selectVersionForByteLength(utf8Bytes.length);
  const dataCodewords = encodeByteDataCodewords(utf8Bytes, spec);
  const allCodewords = buildInterleavedCodewords(dataCodewords, spec);
  return buildQrMatrix(spec, allCodewords);
}

/**
 * Mengonversi matriks QR menjadi elemen `<path>` SVG kompak untuk rendering vektor super tajam.
 */
export function buildQrSvgPath(
  matrix: QrMatrixResult,
  quietZone = 2,
): {
  readonly viewBoxSize: number;
  readonly pathData: string;
} {
  const parts: string[] = [];
  for (let r = 0; r < matrix.size; r += 1) {
    for (let c = 0; c < matrix.size; c += 1) {
      if (matrix.modules[r]![c]) {
        parts.push(`M${c + quietZone} ${r + quietZone}h1v1h-1z`);
      }
    }
  }
  return {
    viewBoxSize: matrix.size + quietZone * 2,
    pathData: parts.join(""),
  };
}
