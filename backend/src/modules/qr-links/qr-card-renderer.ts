import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COMPANY_NAME, type QrCategoryMode, type QrLinkType, type QrLockedCategory } from "@kawan-lrs/shared";
import sharp, { type OverlayOptions } from "sharp";
import { buildQrSvgPath, encodeQrMatrix } from "./qr-encoder.js";

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const LOGO_CANDIDATE_PATHS = [
  path.resolve(CURRENT_DIR, "../../../../frontend/public/images/logo.png"),
  path.resolve(process.cwd(), "frontend/public/images/logo.png"),
  path.resolve(process.cwd(), "../frontend/public/images/logo.png"),
];

const CARD_FONT_FAMILY = '"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';

const CATEGORY_BADGE_LABELS: Record<QrLockedCategory, string> = {
  A: "Kategori A • Layanan & Dukungan",
  B: "Kategori B • Pelaksanaan Proyek",
  C: "Kategori C • Masa Pemeliharaan",
};

/**
 * Wajib melakukan XML escaping pada seluruh teks dinamis sebelum disisipkan ke SVG `sharp`
 * (mencegah XML injection / broken SVG render).
 */
export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * Memecah teks panjang (mis. nama proyek / judul) menjadi beberapa baris aman
 * dengan panjang karakter terukur dan elipsis pada baris terakhir jika masih berlebih.
 */
export function wrapSvgTextLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [""];

  const words = normalized.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const rawWord of words) {
    const word =
      rawWord.length > maxCharsPerLine
        ? `${rawWord.slice(0, Math.max(1, maxCharsPerLine - 1))}…`
        : rawWord;

    if (!current) {
      current = word;
      continue;
    }

    if (current.length + 1 + word.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) {
        break;
      }
    }
  }

  if (lines.length < maxLines && current) {
    lines.push(current);
  } else if (lines.length === maxLines && current) {
    const lastIdx = maxLines - 1;
    const lastLine = lines[lastIdx] ?? "";
    if (!lastLine.endsWith("…")) {
      lines[lastIdx] =
        lastLine.length >= maxCharsPerLine
          ? `${lastLine.slice(0, Math.max(1, maxCharsPerLine - 1))}…`
          : `${lastLine}…`;
    }
  }

  return lines.slice(0, maxLines);
}

/**
 * Menghasilkan SVG vektor kode QR ISO/IEC 18004 (ECC-M) tajam berlatar putih dengan warna korporat `#003B73`.
 */
export async function renderQrSvg(targetUrl: string): Promise<string> {
  const matrix = encodeQrMatrix(targetUrl);
  const { viewBoxSize, pathData } = buildQrSvgPath(matrix, 2);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360" viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" shape-rendering="crispEdges" role="img" aria-label="QR Code KAWAN LRS">
  <rect width="${viewBoxSize}" height="${viewBoxSize}" fill="#FFFFFF"/>
  <path d="${pathData}" fill="#003B73"/>
</svg>`;
}

export interface QrPrintCardInput {
  readonly qrCodeLabel: string;
  readonly shortCode: string;
  readonly shortUrl: string;
  readonly title: string;
  readonly type: QrLinkType;
  readonly categoryMode: QrCategoryMode;
  readonly lockedCategory: QrLockedCategory | null;
  readonly projectName: string | null;
  readonly projectCode: string | null;
  readonly clientName: string | null;
  readonly expiryLabelWib: string;
}

function resolveCorporateLogoPath(): string | null {
  for (const candidate of LOGO_CANDIDATE_PATHS) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Merender Kartu QR Code PNG siap cetak (900×1260 px) korporat PT Len Railway Systems
 * secara deterministik di sisi server menggunakan encoder ISO/IEC 18004 + SVG + `sharp`.
 */
export async function renderQrCardPng(input: QrPrintCardInput): Promise<Buffer> {
  const cardWidth = 900;
  const cardHeight = 1260;

  const isGeneral = input.type === "GENERAL";
  const headlineText = isGeneral
    ? input.title || "Survei Kepuasan Umum"
    : input.projectName || input.title;
  const sublineText = isGeneral
    ? "Pengisian Mandiri • Non-Kontrak"
    : [input.projectCode, input.clientName].filter(Boolean).join(" • ") || "Proyek Aktif LRS";

  const modeBadgeText =
    input.categoryMode === "LOCKED" && input.lockedCategory
      ? CATEGORY_BADGE_LABELS[input.lockedCategory]
      : "Semua Kategori (Klien Bebas Pilih)";

  const headlineLines = wrapSvgTextLines(headlineText, 36, 2);
  const sublineLines = wrapSvgTextLines(sublineText, 48, 2);
  const urlLines = wrapSvgTextLines(input.shortUrl, 48, 2);

  const headlineTspans = headlineLines
    .map(
      (line, idx) =>
        `<tspan x="450" dy="${idx === 0 ? 0 : 34}">${escapeXml(line)}</tspan>`,
    )
    .join("");

  const sublineTspans = sublineLines
    .map(
      (line, idx) =>
        `<tspan x="450" dy="${idx === 0 ? 0 : 24}">${escapeXml(line)}</tspan>`,
    )
    .join("");

  const urlTspans = urlLines
    .map(
      (line, idx) =>
        `<tspan x="450" dy="${idx === 0 ? 0 : 24}">${escapeXml(line)}</tspan>`,
    )
    .join("");

  const accentEndColor = isGeneral ? "#0D9488" : "#D32F2F";
  const boxFill = isGeneral ? "#F0F9FF" : "#F8FAFC";
  const boxStroke = isGeneral ? "#BAE6FD" : "#E2E8F0";
  const badgeFill = isGeneral ? "#CCFBF1" : "#EBF5FF";
  const badgeStroke = isGeneral ? "#5EEAD4" : "#BFDBFE";
  const badgeTextColor = isGeneral ? "#0F766E" : "#003B73";

  const matrix = encodeQrMatrix(input.shortUrl);
  const { viewBoxSize, pathData } = buildQrSvgPath(matrix, 2);
  const qrSizePx = 430;
  const qrScale = qrSizePx / viewBoxSize;

  const baseSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${cardWidth}" height="${cardHeight}" viewBox="0 0 ${cardWidth} ${cardHeight}">
  <defs>
    <linearGradient id="topRail" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#003B73"/>
      <stop offset="52%" stop-color="#0284C7"/>
      <stop offset="100%" stop-color="${accentEndColor}"/>
    </linearGradient>
  </defs>

  <!-- Canvas Latar -->
  <rect width="${cardWidth}" height="${cardHeight}" fill="#F8FAFC"/>
  <rect x="28" y="28" width="844" height="1204" rx="32" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>

  <!-- Garis Aksen Korporat Atas -->
  <rect x="28" y="28" width="844" height="16" rx="8" fill="url(#topRail)"/>

  <!-- Header Perusahaan (Logo dikomposit di atas y=74..166) -->
  <text x="450" y="206" text-anchor="middle" font-family='${CARD_FONT_FAMILY}' font-size="24" font-weight="800" fill="#003B73" letter-spacing="0.5">${escapeXml(COMPANY_NAME.toUpperCase())}</text>
  <text x="450" y="236" text-anchor="middle" font-family='${CARD_FONT_FAMILY}' font-size="16" font-weight="700" fill="#64748B" letter-spacing="2.4">SURVEI KEPUASAN PELANGGAN • FRM-QOP-06-02</text>

  <!-- Kotak Identitas Proyek / Umum -->
  <rect x="76" y="266" width="748" height="148" rx="22" fill="${boxFill}" stroke="${boxStroke}" stroke-width="2"/>
  <text x="450" y="316" text-anchor="middle" font-family='${CARD_FONT_FAMILY}' font-size="25" font-weight="800" fill="#0F172A">${headlineTspans}</text>
  <text x="450" y="378" text-anchor="middle" font-family='${CARD_FONT_FAMILY}' font-size="17" font-weight="600" fill="#475569">${sublineTspans}</text>

  <!-- Bingkai & Vektor QR Code ISO/IEC 18004 (430x430 pada x=235, y=456) -->
  <rect x="205" y="436" width="490" height="470" rx="28" fill="#FFFFFF" stroke="${isGeneral ? "#7DD3FC" : "#CBD5E1"}" stroke-width="2.5" ${isGeneral ? 'stroke-dasharray="10 8"' : ""}/>
  <g transform="translate(235, 456) scale(${qrScale.toFixed(6)})" shape-rendering="crispEdges">
    <rect width="${viewBoxSize}" height="${viewBoxSize}" fill="#FFFFFF"/>
    <path d="${pathData}" fill="#003B73"/>
  </g>

  <!-- Badge Mode Kategori -->
  <rect x="190" y="932" width="520" height="44" rx="22" fill="${badgeFill}" stroke="${badgeStroke}" stroke-width="1.5"/>
  <text x="450" y="960" text-anchor="middle" font-family='${CARD_FONT_FAMILY}' font-size="18" font-weight="800" fill="${badgeTextColor}">${escapeXml(modeBadgeText)}</text>

  <!-- Kode & Masa Berlaku WIB -->
  <text x="450" y="1014" text-anchor="middle" font-family='${CARD_FONT_FAMILY}' font-size="17" font-weight="700" fill="#334155">${escapeXml(input.qrCodeLabel)}  •  ${escapeXml(input.expiryLabelWib)}</text>

  <!-- Kotak Short URL -->
  <rect x="96" y="1038" width="708" height="74" rx="16" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="1.5"/>
  <text x="450" y="1072" text-anchor="middle" font-family='"Consolas", "Courier New", monospace' font-size="17" font-weight="700" fill="#0F172A">${urlTspans}</text>

  <!-- Petunjuk Pindai -->
  <line x1="96" y1="1140" x2="804" y2="1140" stroke="#F1F5F9" stroke-width="2"/>
  <text x="450" y="1174" text-anchor="middle" font-family='${CARD_FONT_FAMILY}' font-size="16" font-weight="600" fill="#64748B">Arahkan kamera smartphone ke QR Code untuk membuka Portal KAWAN LRS tanpa login.</text>
  <text x="450" y="1202" text-anchor="middle" font-family='${CARD_FONT_FAMILY}' font-size="14" font-weight="600" fill="#94A3B8">Komitmen Mutu ISO 9001 &amp; SMAP ISO 37001 • ${escapeXml(COMPANY_NAME)}</text>
</svg>`;

  const composites: OverlayOptions[] = [];

  const logoPath = resolveCorporateLogoPath();
  if (logoPath) {
    const resizedLogo = await sharp(logoPath)
      .resize({ width: 220, height: 84, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    const meta = await sharp(resizedLogo).metadata();
    const logoWidth = meta.width ?? 180;
    const logoHeight = meta.height ?? 72;
    composites.push({
      input: resizedLogo,
      left: Math.round((cardWidth - logoWidth) / 2),
      top: Math.round(74 + (92 - logoHeight) / 2),
    });
  }

  let pipeline = sharp(Buffer.from(baseSvg, "utf8"));
  if (composites.length > 0) {
    pipeline = pipeline.composite(composites);
  }
  return pipeline.png({ compressionLevel: 9 }).toBuffer();
}
