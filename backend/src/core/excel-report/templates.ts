import { ALL_SURVEY_INDICATORS, COMPANY_NAME, INDICATOR_CODES } from "@kawan-lrs/shared";
import ExcelJS from "exceljs";

export const SURVEY_SHEET_NAMES = {
  TEMPLATE: "Import Survei",
  LEGACY_TEMPLATE: "Data_Survei",
  EXPORT: "Data Survei",
  LEGACY_ALL: "All",
  MONITORING: "Monitoring Proyek",
} as const;

export const COMPLAINT_SHEET_NAMES = {
  TEMPLATE: "Import Keluhan",
  LEGACY_TEMPLATE: "Data_Keluhan",
  EXPORT: "Data Keluhan",
  LEGACY: "Keluhan",
} as const;

/**
 * 53 Kolom Baku Template Resmi Survei (identik dengan legacy templateGenerator.js).
 */
export const SURVEY_TEMPLATE_COLUMNS: readonly string[] = [
  "Tanggal Survei",
  "Nama Responden",
  "Instansi",
  "Proyek",
  "Kategori",
  "Kode Proyek",
  "Bagian",
  "Jabatan",
  "Personel Pendamping",
  ...INDICATOR_CODES.flatMap((code) => [`Kpt ${code}`, `Kps ${code}`]),
  "Alasan Skor < 4",
  "Saran / Masukan",
];

/**
 * 14 Kolom Baku Template Resmi Keluhan (identik dengan legacy templateGenerator.js).
 */
export const COMPLAINT_TEMPLATE_COLUMNS: readonly string[] = [
  "Tanggal Keluhan",
  "Kode Proyek",
  "Nama Proyek",
  "Jenis Keluhan",
  "Uraian Keluhan",
  "Status Keluhan",
  "Urgensi",
  "PIC",
  "Pimpinan Proyek",
  "Site Manager",
  "Admin Proyek",
  "Analisa Penyebab (RCA)",
  "Tindakan Koreksi",
  "Tindakan Pencegahan (CAPA)",
];

function rowFromMap(columns: readonly string[], values: Record<string, string | number>): (string | number)[] {
  return columns.map((col) => (values[col] !== undefined ? values[col] : ""));
}

function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF003B73" },
  };
  row.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  row.height = 24;
}

function applyAutoColumnWidths(sheet: ExcelJS.Worksheet): void {
  sheet.columns.forEach((col) => {
    let maxLen = 12;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? "").length;
      if (len > maxLen) maxLen = len;
    });
    col.width = Math.min(44, Math.max(12, maxLen + 3));
  });
}

async function workbookToBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Generator template bersih `.xlsx` khusus **Import Survei** (2 sheet: `Import Survei` & `Panduan_&_Referensi`).
 */
export async function generateSurveyTemplateBuffer(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = COMPANY_NAME;
  workbook.created = new Date();

  const wsData = workbook.addWorksheet(SURVEY_SHEET_NAMES.TEMPLATE);
  const headerRow = wsData.addRow([...SURVEY_TEMPLATE_COLUMNS]);
  styleHeaderRow(headerRow);
  wsData.views = [{ state: "frozen", ySplit: 1 }];

  const sampleA = rowFromMap(SURVEY_TEMPLATE_COLUMNS, {
    "Tanggal Survei": "2026-03-10",
    "Nama Responden": "Budi Santoso, S.T.",
    Instansi: "PT Kereta Api Indonesia (Persero)",
    Proyek: "Sistem Persinyalan Elektrik Lintas Manggarai - Bekasi",
    Kategori: "A",
    "Kode Proyek": "CTR-LRS-2026-001",
    Bagian: "Divisi Sintelis",
    Jabatan: "Manajer Operasi",
    "Personel Pendamping": "Ir. Dwi Suryanto, S.T.",
    "Kpt A1": 5,
    "Kps A1": 5,
    "Kpt A2": 5,
    "Kps A2": 4,
    "Kpt A3": 4,
    "Kps A3": 4,
    "Kpt A4": 5,
    "Kps A4": 5,
    "Kpt A5": 4,
    "Kps A5": 4,
    "Alasan Skor < 4": "",
    "Saran / Masukan": "Respon tim layanan teknis sangat cepat dan komunikatif.",
  });

  const sampleB = rowFromMap(SURVEY_TEMPLATE_COLUMNS, {
    "Tanggal Survei": "2026-03-12",
    "Nama Responden": "Siti Rahmawati, M.T.",
    Instansi: "PT MRT Jakarta (Perseroda)",
    Proyek: "Pemasangan Platform Screen Door (PSD) Stasiun MRT Fase 2",
    Kategori: "B",
    "Kode Proyek": "CTR-LRS-2025-032",
    Bagian: "Divisi Sistem Stasiun",
    Jabatan: "Project Coordinator",
    "Personel Pendamping": "Reza Firmansyah, S.T.",
    "Kpt B1": 5,
    "Kps B1": 3,
    "Kpt B2": 5,
    "Kps B2": 4,
    "Kpt B3": 5,
    "Kps B3": 5,
    "Kpt B4": 4,
    "Kps B4": 4,
    "Kpt B5": 4,
    "Kps B5": 4,
    "Kpt B6": 5,
    "Kps B6": 4,
    "Kpt B7": 5,
    "Kps B7": 4,
    "Kpt B8": 5,
    "Kps B8": 5,
    "Kpt B9": 5,
    "Kps B9": 5,
    "Kpt B10": 5,
    "Kps B10": 5,
    "Kpt B11": 4,
    "Kps B11": 4,
    "Alasan Skor < 4": "B1: Pengiriman sensor pintu sempat tertunda 1 minggu dari jadwal awal.",
    "Saran / Masukan": "Kepatuhan K3L dan penggunaan APD di lapangan sangat baik.",
  });

  const sampleC = rowFromMap(SURVEY_TEMPLATE_COLUMNS, {
    "Tanggal Survei": "2026-03-15",
    "Nama Responden": "Agus Setiawan",
    Instansi: "Ditjen Perkeretaapian Kemenhub",
    Proyek: "Survei Umum (Non-Kontrak)",
    Kategori: "C",
    "Kode Proyek": "GENERAL",
    Bagian: "Unit Pemeliharaan Fasilitas",
    Jabatan: "Kepala Seksi Perawatan",
    "Personel Pendamping": "Tim Layanan LRS",
    "Kpt C1": 5,
    "Kps C1": 5,
    "Kpt C2": 4,
    "Kps C2": 4,
    "Kpt C3": 5,
    "Kps C3": 4,
    "Kpt C4": 5,
    "Kps C4": 5,
    "Kpt C5": 4,
    "Kps C5": 4,
    "Alasan Skor < 4": "",
    "Saran / Masukan": "Ketersediaan suku cadang dan dukungan purna jual sangat memuaskan.",
  });

  wsData.addRow(sampleA);
  wsData.addRow(sampleB);
  wsData.addRow(sampleC);
  applyAutoColumnWidths(wsData);

  const wsGuide = workbook.addWorksheet("Panduan_&_Referensi");
  wsGuide.addRow(["PANDUAN PENGISIAN TEMPLATE IMPORT SURVEI — KAWAN LRS"]);
  wsGuide.addRow([`${COMPANY_NAME} (FRM-QOP-06-02)`]);
  wsGuide.addRow([]);
  const guideHeader = wsGuide.addRow(["Aturan Umum", "Keterangan"]);
  styleHeaderRow(guideHeader);
  wsGuide.addRow(["Sheet Data Utama", 'Isi data pada sheet "Import Survei" dengan header di Baris 1.']);
  wsGuide.addRow([
    "Kategori (Opsional)",
    "Boleh dikosongkan — sistem mendeteksi otomatis dari kolom Kpt/Kps terisi (A1–A5, B1–B11, C1–C5). Baris multi-kategori dipecah otomatis.",
  ]);
  wsGuide.addRow([
    "Format Tanggal Survei",
    "Mendukung Excel date, ISO YYYY-MM-DD, DD/MM/YYYY, M/D/YYYY, atau tahun 4 digit (mis. 2025). Zona waktu standar WIB (Asia/Jakarta).",
  ]);
  wsGuide.addRow([
    "Alasan Skor < 4",
    'Opsional saat impor historis; disarankan format "B1: alasan; B5: alasan". Jika kosong akan diberi catatan default historis.',
  ]);
  wsGuide.addRow([]);
  const indHeader = wsGuide.addRow(["Kode Indikator", "Deskripsi Indikator (FRM-QOP-06-02)"]);
  styleHeaderRow(indHeader);
  for (const ind of ALL_SURVEY_INDICATORS) {
    wsGuide.addRow([ind.code, ind.textId]);
  }
  wsGuide.getColumn(1).width = 28;
  wsGuide.getColumn(2).width = 82;

  return workbookToBuffer(workbook);
}

/**
 * Generator template bersih `.xlsx` khusus **Import Keluhan** (2 sheet: `Import Keluhan` & `Panduan_&_Referensi`).
 */
export async function generateComplaintTemplateBuffer(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = COMPANY_NAME;
  workbook.created = new Date();

  const wsData = workbook.addWorksheet(COMPLAINT_SHEET_NAMES.TEMPLATE);
  const headerRow = wsData.addRow([...COMPLAINT_TEMPLATE_COLUMNS]);
  styleHeaderRow(headerRow);
  wsData.views = [{ state: "frozen", ySplit: 1 }];

  const sample1 = rowFromMap(COMPLAINT_TEMPLATE_COLUMNS, {
    "Tanggal Keluhan": "2026-03-08",
    "Kode Proyek": "CTR-LRS-2026-001",
    "Nama Proyek": "Sistem Persinyalan Elektrik Lintas Manggarai - Bekasi",
    "Jenis Keluhan": "Teknis",
    "Uraian Keluhan": "Indikasi lampu sinyal keluar jalur 3 sempat berkedip tidak stabil saat hujan lebat.",
    "Status Keluhan": "Open",
    Urgensi: "Tinggi",
    PIC: "Ir. Dwi Suryanto, S.T.",
    "Pimpinan Proyek": "Ir. Dwi Suryanto, S.T.",
    "Site Manager": "Budi Santoso, Dipl.Eng.",
    "Admin Proyek": "Rina Kartika, S.E.",
    "Analisa Penyebab (RCA)": "Konektor kabel junction box mengalami kelembapan.",
    "Tindakan Koreksi": "Penggantian seal karet tahan air dan pengecekan isolasi kabel.",
    "Tindakan Pencegahan (CAPA)": "Jadwal inspeksi kekedapan junction box menjelang musim hujan.",
  });

  const sample2 = rowFromMap(COMPLAINT_TEMPLATE_COLUMNS, {
    "Tanggal Keluhan": "2026-03-11",
    "Kode Proyek": "CTR-LRS-2026-014",
    "Nama Proyek": "Upgrade Jaringan Telekomunikasi Operasi KRL Jabodetabek",
    "Jenis Keluhan": "Non Teknis",
    "Uraian Keluhan": "Revisi dokumen berita acara uji terima redundansi fiber belum diterima tim pengawas.",
    "Status Keluhan": "In Progress",
    Urgensi: "Sedang",
    PIC: "Reza Firmansyah, S.T.",
    "Pimpinan Proyek": "Reza Firmansyah, S.T.",
    "Site Manager": "Annisa Rahmadani, M.T.",
    "Admin Proyek": "Dedi Kurniawan",
    "Analisa Penyebab (RCA)": "Menunggu penandatanganan lembar verifikasi dari pengawas lapangan.",
    "Tindakan Koreksi": "Koordinasi percepatan tanda tangan dan distribusi salinan digital.",
    "Tindakan Pencegahan (CAPA)": "Standarisasi checklist serah terima dokumen H+2 setelah pengujian.",
  });

  const sample3 = rowFromMap(COMPLAINT_TEMPLATE_COLUMNS, {
    "Tanggal Keluhan": "2026-02-20",
    "Kode Proyek": "CTR-LRS-2025-078",
    "Nama Proyek": "Pemeliharaan Berkala Interlocking & Gardu Traksi Lintas Jawa",
    "Jenis Keluhan": "Teknis",
    "Uraian Keluhan": "Pelindung kabel sementara di koridor ruang relay perlu dirapikan demi keselamatan kerja.",
    "Status Keluhan": "Resolved",
    Urgensi: "Rendah",
    PIC: "Fajar Nugraha, S.T.",
    "Pimpinan Proyek": "Fajar Nugraha, S.T.",
    "Site Manager": "Budi Santoso, Dipl.Eng.",
    "Admin Proyek": "",
    "Analisa Penyebab (RCA)": "Kabel pengujian belum dipasang pelindung kabel lantai pasca uji fungsi.",
    "Tindakan Koreksi": "Pemasangan cable protector standar K3L pada seluruh koridor akses.",
    "Tindakan Pencegahan (CAPA)": "Audit housekeeping K3L wajib sebelum tim meninggalkan lokasi kerja.",
  });

  wsData.addRow(sample1);
  wsData.addRow(sample2);
  wsData.addRow(sample3);
  applyAutoColumnWidths(wsData);

  const wsGuide = workbook.addWorksheet("Panduan_&_Referensi");
  wsGuide.addRow(["PANDUAN PENGISIAN TEMPLATE IMPORT KELUHAN — KAWAN LRS"]);
  wsGuide.addRow([COMPANY_NAME]);
  wsGuide.addRow([]);
  const guideHeader = wsGuide.addRow(["Kolom", "Aturan Pengisian"]);
  styleHeaderRow(guideHeader);
  wsGuide.addRow(["Sheet Data Utama", 'Isi data pada sheet "Import Keluhan" dengan header di Baris 1.']);
  wsGuide.addRow([
    "Kolom Wajib (5)",
    '"Tanggal Keluhan", "Nama Proyek", "Jenis Keluhan", "Uraian Keluhan", dan "Status Keluhan".',
  ]);
  wsGuide.addRow(["Jenis Keluhan", 'Isi "Teknis" atau "Non Teknis".']);
  wsGuide.addRow([
    "Status Keluhan",
    'Isi "Open", "In Progress", atau "Resolved" ("CLOSE"/"Closed" otomatis dikonversi ke "Resolved").',
  ]);
  wsGuide.getColumn(1).width = 28;
  wsGuide.getColumn(2).width = 82;

  return workbookToBuffer(workbook);
}
