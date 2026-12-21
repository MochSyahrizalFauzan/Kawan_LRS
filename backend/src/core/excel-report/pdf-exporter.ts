import { COMPANY_NAME, SMAP_ISO_37001_URL } from "@kawan-lrs/shared";
import type { CsiSummaryResult } from "../csi-engine/index.js";
import { formatWibDateTime } from "./sanitize.js";

/**
 * Menormalisasi teks ke karakter aman WinAnsi / ASCII Helvetica agar simbol seperti
 * `×`, `–`, `—`, `≥`, `≤`, kutip lengkung, dan karakter kontrol tidak rusak pada PDF viewer.
 */
export function normalizePdfText(raw: string): string {
  return raw
    .replaceAll("\u00D7", "x") // ×
    .replaceAll("\u2013", "-") // –
    .replaceAll("\u2014", "-") // —
    .replaceAll("\u2265", ">=") // ≥
    .replaceAll("\u2264", "<=") // ≤
    .replaceAll("\u2022", "-") // •
    .replaceAll("\u2026", "...") // …
    .replaceAll("\u201C", '"')
    .replaceAll("\u201D", '"')
    .replaceAll("\u2018", "'")
    .replaceAll("\u2019", "'")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdfLiteral(text: string): string {
  return normalizePdfText(text)
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function truncateText(text: string, maxLen: number): string {
  const clean = normalizePdfText(text);
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 3))}...`;
}

interface PdfPageBuilder {
  readonly ops: string[];
}

function createPage(): PdfPageBuilder {
  return { ops: [] };
}

function drawRect(
  page: PdfPageBuilder,
  x: number,
  y: number,
  w: number,
  h: number,
  fillRgb?: [number, number, number],
  strokeRgb?: [number, number, number],
): void {
  const parts: string[] = ["q"];
  if (fillRgb) {
    parts.push(`${fillRgb[0]} ${fillRgb[1]} ${fillRgb[2]} rg`);
  }
  if (strokeRgb) {
    parts.push(`${strokeRgb[0]} ${strokeRgb[1]} ${strokeRgb[2]} RG 0.6 w`);
  }
  parts.push(`${x} ${y} ${w} ${h} re`);
  if (fillRgb && strokeRgb) parts.push("B");
  else if (fillRgb) parts.push("f");
  else parts.push("S");
  parts.push("Q");
  page.ops.push(parts.join(" "));
}

function drawText(
  page: PdfPageBuilder,
  text: string,
  x: number,
  y: number,
  size: number,
  options: { bold?: boolean; rgb?: [number, number, number] } = {},
): void {
  const font = options.bold ? "/F2" : "/F1";
  const rgb = options.rgb ?? [0.06, 0.09, 0.16];
  page.ops.push(
    `q ${rgb[0]} ${rgb[1]} ${rgb[2]} rg BT ${font} ${size} Tf ${x} ${y} Td (${escapePdfLiteral(text)}) Tj ET Q`,
  );
}

/**
 * Mengompilasi kumpulan stream halaman A4 (595 x 842 pt) menjadi Buffer PDF 1.4 valid (`%PDF-1.4`)
 * dengan xref table akurat dan 0 dependensi eksternal.
 */
function compilePdfDocument(pages: readonly PdfPageBuilder[]): Buffer {
  // Object IDs:
  // 1: Catalog, 2: Pages, 3: Font F1 (Helvetica), 4: Font F2 (Helvetica-Bold)
  // For each page i: contentObjId = 5 + i*2, pageObjId = 6 + i*2
  const objects: Array<{ id: number; body: string }> = [];
  const pageIds: number[] = [];

  for (let i = 0; i < pages.length; i += 1) {
    const contentId = 5 + i * 2;
    const pageId = 6 + i * 2;
    pageIds.push(pageId);

    const stream = pages[i]!.ops.join("\n");
    const streamLen = Buffer.byteLength(stream, "latin1");
    objects.push({
      id: contentId,
      body: `<< /Length ${streamLen} >>\nstream\n${stream}\nendstream`,
    });
    objects.push({
      id: pageId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
    });
  }

  const allObjects: Array<{ id: number; body: string }> = [
    { id: 1, body: "<< /Type /Catalog /Pages 2 0 R >>" },
    {
      id: 2,
      body: `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`,
    },
    { id: 3, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>" },
    { id: 4, body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>" },
    ...objects,
  ].sort((a, b) => a.id - b.id);

  const chunks: string[] = ["%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"];
  const offsets: number[] = [0]; // entry 0 is free object
  let currentOffset = Buffer.byteLength(chunks[0]!, "latin1");

  for (const obj of allObjects) {
    offsets.push(currentOffset);
    const serialized = `${obj.id} 0 obj\n${obj.body}\nendobj\n`;
    chunks.push(serialized);
    currentOffset += Buffer.byteLength(serialized, "latin1");
  }

  const xrefOffset = currentOffset;
  const xrefLines: string[] = [`xref\n0 ${allObjects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i < offsets.length; i += 1) {
    xrefLines.push(`${String(offsets[i]!).padStart(10, "0")} 00000 n \n`);
  }

  const trailer = `trailer\n<< /Size ${allObjects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(xrefLines.join(""), trailer);

  return Buffer.from(chunks.join(""), "latin1");
}

export interface ExecutivePdfReportInput {
  readonly csiSummary: CsiSummaryResult;
  readonly targetCsiPct: number;
  readonly periodLabel: string;
  readonly projectLabel: string;
  readonly complaints?: {
    readonly total: number;
    readonly open: number;
    readonly inProgress: number;
    readonly resolved: number;
    readonly slaBreached: number;
  };
}

/**
 * Menghasilkan laporan evaluasi eksekutif KAWAN LRS dalam format PDF 1.4 (`%PDF-1.4`)
 * multi-halaman A4 (Ringkasan Eksekutif CSI, Kategori A/B/C, Proyek, dan Matriks 21 Indikator).
 */
export function exportExecutiveReportToPdf(input: ExecutivePdfReportInput): Buffer {
  const { csiSummary, targetCsiPct, periodLabel, projectLabel, complaints } = input;
  const exportedWib = formatWibDateTime(new Date());

  // =========================================================================
  // HALAMAN 1: RINGKASAN EKSEKUTIF, KATEGORI A/B/C & PROYEK
  // =========================================================================
  const page1 = createPage();

  // Header korporat PT Len Railway Systems (#003B73)
  drawRect(page1, 0, 768, 595, 74, [0, 0.23, 0.45]);
  drawRect(page1, 0, 764, 595, 4, [0.83, 0.18, 0.18]);
  drawText(page1, "KAWAN LRS - LAPORAN EVALUASI KEPUASAN PELANGGAN (CSI)", 36, 810, 13, {
    bold: true,
    rgb: [1, 1, 1],
  });
  drawText(page1, `${COMPANY_NAME} | FRM-QOP-06-02 | Diekspor: ${exportedWib}`, 36, 788, 9, {
    rgb: [0.86, 0.92, 0.98],
  });

  // Baris Konteks Filter
  drawRect(page1, 36, 718, 523, 34, [0.97, 0.98, 0.99], [0.85, 0.89, 0.93]);
  drawText(page1, `Proyek: ${truncateText(projectLabel, 48)}`, 46, 738, 9, { bold: true });
  drawText(page1, `Periode (WIB): ${truncateText(periodLabel, 40)}`, 46, 725, 8.5, {
    rgb: [0.35, 0.42, 0.5],
  });

  // 4 Kartu KPI Eksekutif
  const kpiCards = [
    {
      label: "CSI TOTAL (%)",
      value: `${csiSummary.matrix.csiTotal.toFixed(2)}%`,
      sub: `${csiSummary.matrix.predicate.labelId} (Target ${targetCsiPct.toFixed(1)}%)`,
    },
    {
      label: "TOTAL RESPONDEN",
      value: String(csiSummary.matrix.respondentCount),
      sub: `Skor < 4: ${csiSummary.matrix.lowScoreResponseCount} responden`,
    },
    {
      label: "RATA-RATA I / S",
      value: `${csiSummary.matrix.avgI.toFixed(2)} / ${csiSummary.matrix.avgS.toFixed(2)}`,
      sub: `Indikator terukur: ${csiSummary.matrix.ratedIndicatorCount}/21`,
    },
    {
      label: "KELUHAN & SLA",
      value: complaints ? String(complaints.total) : "-",
      sub: complaints ? `Open: ${complaints.open}, Breached: ${complaints.slaBreached}` : "Ringkasan Survei",
    },
  ];

  kpiCards.forEach((card, idx) => {
    const x = 36 + idx * 133;
    drawRect(page1, x, 646, 125, 60, [1, 1, 1], [0.84, 0.88, 0.92]);
    drawText(page1, card.label, x + 8, 692, 7.5, { bold: true, rgb: [0.35, 0.42, 0.5] });
    drawText(page1, card.value, x + 8, 672, 13, { bold: true, rgb: [0, 0.23, 0.45] });
    drawText(page1, truncateText(card.sub, 23), x + 8, 655, 7, { rgb: [0.4, 0.46, 0.54] });
  });

  // Bagian 1: Ringkasan Per Kategori (A/B/C)
  let y = 618;
  drawText(page1, "1. RINGKASAN CSI PER KATEGORI (FRM-QOP-06-02)", 36, y, 10, {
    bold: true,
    rgb: [0, 0.23, 0.45],
  });
  y -= 18;
  drawRect(page1, 36, y - 4, 523, 18, [0.94, 0.96, 0.98], [0.85, 0.89, 0.93]);
  drawText(page1, "Kat", 44, y + 1, 8, { bold: true });
  drawText(page1, "Nama Kategori", 82, y + 1, 8, { bold: true });
  drawText(page1, "Indikator", 310, y + 1, 8, { bold: true });
  drawText(page1, "CSI (%)", 385, y + 1, 8, { bold: true });
  drawText(page1, "Predikat Mutu", 455, y + 1, 8, { bold: true });
  y -= 18;

  for (const cat of csiSummary.byCategory) {
    drawRect(page1, 36, y - 4, 523, 18, [1, 1, 1], [0.91, 0.93, 0.95]);
    drawText(page1, cat.code, 44, y + 1, 8.5, { bold: true });
    drawText(page1, truncateText(cat.nameId, 38), 82, y + 1, 8.5);
    drawText(page1, String(cat.ratedCount), 316, y + 1, 8.5);
    drawText(page1, cat.hasData ? `${cat.csiPct.toFixed(2)}%` : "-", 385, y + 1, 8.5, { bold: true });
    drawText(page1, cat.predicate.labelId, 455, y + 1, 8.5);
    y -= 18;
  }

  // Bagian 2: Ringkasan CSI Per Proyek (maks 16 baris pada Halaman 1)
  y -= 18;
  drawText(page1, "2. RINGKASAN CSI PER PROYEK", 36, y, 10, {
    bold: true,
    rgb: [0, 0.23, 0.45],
  });
  y -= 18;
  drawRect(page1, 36, y - 4, 523, 18, [0.94, 0.96, 0.98], [0.85, 0.89, 0.93]);
  drawText(page1, "Kode", 42, y + 1, 8, { bold: true });
  drawText(page1, "Nama Proyek", 130, y + 1, 8, { bold: true });
  drawText(page1, "Resp", 365, y + 1, 8, { bold: true });
  drawText(page1, "CSI (%)", 410, y + 1, 8, { bold: true });
  drawText(page1, "Predikat", 472, y + 1, 8, { bold: true });
  y -= 18;

  const projectsToShow = csiSummary.byProject.slice(0, 16);
  for (const proj of projectsToShow) {
    drawRect(page1, 36, y - 4, 523, 18, [1, 1, 1], [0.91, 0.93, 0.95]);
    drawText(page1, truncateText(proj.projectCode, 16), 42, y + 1, 8);
    drawText(page1, truncateText(proj.projectName, 40), 130, y + 1, 8);
    drawText(page1, String(proj.respondentCount), 370, y + 1, 8);
    drawText(page1, `${proj.csiTotal.toFixed(2)}%`, 410, y + 1, 8, { bold: true });
    drawText(page1, proj.predicate.labelId, 472, y + 1, 8);
    y -= 18;
  }

  // Footer Halaman 1
  drawText(
    page1,
    `Komitmen Mutu ISO 9001 & SMAP ISO 37001 (${SMAP_ISO_37001_URL}) - Halaman 1 dari 2`,
    36,
    28,
    7.5,
    { rgb: [0.45, 0.5, 0.58] },
  );

  // =========================================================================
  // HALAMAN 2: MATRIKS PERHITUNGAN CSI (21 INDIKATOR FRM-QOP-06-02)
  // =========================================================================
  const page2 = createPage();
  drawRect(page2, 0, 792, 595, 50, [0, 0.23, 0.45]);
  drawText(page2, "3. MATRIKS PERHITUNGAN CSI (21 INDIKATOR FRM-QOP-06-02)", 36, 814, 11, {
    bold: true,
    rgb: [1, 1, 1],
  });
  drawText(page2, `Filter: ${truncateText(projectLabel, 40)} | Periode: ${truncateText(periodLabel, 32)}`, 36, 800, 8, {
    rgb: [0.86, 0.92, 0.98],
  });

  let my = 762;
  drawRect(page2, 36, my - 4, 523, 18, [0.94, 0.96, 0.98], [0.85, 0.89, 0.93]);
  drawText(page2, "Kode", 42, my + 1, 7.5, { bold: true });
  drawText(page2, "Indikator Penilaian", 76, my + 1, 7.5, { bold: true });
  drawText(page2, "N", 315, my + 1, 7.5, { bold: true });
  drawText(page2, "I", 345, my + 1, 7.5, { bold: true });
  drawText(page2, "S", 388, my + 1, 7.5, { bold: true });
  drawText(page2, "GAP", 432, my + 1, 7.5, { bold: true });
  drawText(page2, "IxS", 476, my + 1, 7.5, { bold: true });
  drawText(page2, "<4", 534, my + 1, 7.5, { bold: true });
  my -= 18;

  for (const row of csiSummary.matrix.rows) {
    drawRect(page2, 36, my - 4, 523, 18, [1, 1, 1], [0.92, 0.94, 0.96]);
    drawText(page2, row.code, 42, my + 1, 7.5, { bold: true });
    drawText(page2, truncateText(row.textId, 45), 76, my + 1, 7.5);
    drawText(page2, String(row.satCount), 315, my + 1, 7.5);
    drawText(page2, row.hasRatings ? row.indexI.toFixed(1) : "-", 345, my + 1, 7.5);
    drawText(page2, row.hasRatings ? row.indexS.toFixed(1) : "-", 388, my + 1, 7.5);
    drawText(page2, row.hasRatings ? row.gap.toFixed(1) : "-", 432, my + 1, 7.5);
    drawText(page2, row.hasRatings ? row.impSatisf.toFixed(0) : "-", 476, my + 1, 7.5);
    drawText(page2, String(row.lowScoreCount), 534, my + 1, 7.5, {
      bold: row.lowScoreCount > 0,
      rgb: row.lowScoreCount > 0 ? [0.78, 0.14, 0.14] : [0.35, 0.42, 0.5],
    });
    my -= 18;
  }

  // Baris Total Matriks
  my -= 4;
  drawRect(page2, 36, my - 6, 523, 22, [0.92, 0.96, 1], [0, 0.23, 0.45]);
  drawText(
    page2,
    `TOTAL CSI: ${csiSummary.matrix.csiTotal.toFixed(2)}% (${csiSummary.matrix.predicate.labelId}) | Sum I: ${csiSummary.matrix.totalSumI.toFixed(2)} | Sum IxS: ${csiSummary.matrix.totalSumIxS.toFixed(2)}`,
    44,
    my + 2,
    8.5,
    { bold: true, rgb: [0, 0.23, 0.45] },
  );

  drawText(
    page2,
    `KAWAN LRS - ${COMPANY_NAME} | Diekspor: ${exportedWib} - Halaman 2 dari 2`,
    36,
    28,
    7.5,
    { rgb: [0.45, 0.5, 0.58] },
  );

  return compilePdfDocument([page1, page2]);
}
