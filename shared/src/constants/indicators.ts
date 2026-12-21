/**
 * KAWAN LRS — Konstanta Instrumen Survei Kepuasan Pelanggan (FRM-QOP-06-02)
 * PT Len Railway Systems
 *
 * 3 Kategori Utama (A, B, C) dan 21 Indikator Dual-Metric (Skala 1–5):
 * - Tingkat Kepentingan (Importance)
 * - Tingkat Kepuasan (Satisfaction) — wajib alasan jika skor < 4 (1, 2, atau 3)
 */

export const SYSTEM_TIMEZONE = "Asia/Jakarta" as const;
export const COMPLAINT_SLA_HOURS = 48 as const;
export const SMAP_ISO_37001_URL = "https://lrs.co.id/about-us/smap" as const;
export const COMPANY_NAME = "PT Len Railway Systems" as const;

export const SURVEY_SCORE_MIN = 1 as const;
export const SURVEY_SCORE_MAX = 5 as const;
export const LOW_SATISFACTION_THRESHOLD = 4 as const;
export const MIN_LOW_SCORE_REASON_LENGTH = 10 as const;

export type SurveyCategoryCode = "A" | "B" | "C";

export interface SurveyIndicatorDefinition {
  readonly code: IndicatorCode;
  readonly category: SurveyCategoryCode;
  readonly textId: string;
  readonly textEn: string;
}

export interface SurveyCategoryDefinition {
  readonly code: SurveyCategoryCode;
  readonly nameId: string;
  readonly nameEn: string;
  readonly descriptionId: string;
  readonly descriptionEn: string;
  readonly indicators: readonly SurveyIndicatorDefinition[];
}

export const INDICATOR_CODES = [
  "A1", "A2", "A3", "A4", "A5",
  "B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9", "B10", "B11",
  "C1", "C2", "C3", "C4", "C5",
] as const;

export type IndicatorCode = (typeof INDICATOR_CODES)[number];

export const SURVEY_CATEGORIES: readonly SurveyCategoryDefinition[] = [
  {
    code: "A",
    nameId: "Layanan & Dukungan",
    nameEn: "Services & Support",
    descriptionId:
      "Evaluasi keramahan, komunikasi, pemahaman kebutuhan pelanggan, kualitas solusi, dan kejelasan teknis personel PT Len Railway Systems.",
    descriptionEn:
      "Evaluation of friendliness, communication, understanding of customer needs, solution quality, and technical clarity of PT Len Railway Systems personnel.",
    indicators: [
      {
        code: "A1",
        category: "A",
        textId: "Keramahan personal PT Len Railway Systems",
        textEn: "Friendliness of PT Len Railway Systems personnel",
      },
      {
        code: "A2",
        category: "A",
        textId: "Kemampuan komunikasi personal PT Len Railway Systems",
        textEn: "Communication skills of PT Len Railway Systems personnel",
      },
      {
        code: "A3",
        category: "A",
        textId: "Pemahaman kebutuhan pelanggan",
        textEn: "Understanding of customer needs",
      },
      {
        code: "A4",
        category: "A",
        textId: "Kualitas dan relevansi solusi/saran yang ditawarkan",
        textEn: "Quality and relevance of proposed solutions/advice",
      },
      {
        code: "A5",
        category: "A",
        textId: "Kejelasan penjelasan teknis",
        textEn: "Clarity of technical explanations",
      },
    ],
  },
  {
    code: "B",
    nameId: "Pelaksanaan Proyek",
    nameEn: "Project Execution",
    descriptionId:
      "Evaluasi ketepatan waktu, koordinasi tim, kompetensi teknis, kerapihan kerja, penanganan kendala, dan budaya K3L.",
    descriptionEn:
      "Evaluation of timeliness, team coordination, technical competence, workmanship, issue handling, and HSE culture.",
    indicators: [
      {
        code: "B1",
        category: "B",
        textId: "Ketepatan waktu pelaksanaan proyek",
        textEn: "Project execution timeliness",
      },
      {
        code: "B2",
        category: "B",
        textId: "Kerjasama dan koordinasi tim proyek",
        textEn: "Cooperation and coordination of the project team",
      },
      {
        code: "B3",
        category: "B",
        textId: "Kompetensi teknis tim proyek",
        textEn: "Technical competence of the project team",
      },
      {
        code: "B4",
        category: "B",
        textId: "Kerapihan pekerjaan tim proyek",
        textEn: "Workmanship and neatness of the project team",
      },
      {
        code: "B5",
        category: "B",
        textId: "Tingkat kesalahan/pengulangan pekerjaan",
        textEn: "Rate of errors/rework in project execution",
      },
      {
        code: "B6",
        category: "B",
        textId: "Kecepatan dalam menangani kendala di lapangan",
        textEn: "Promptness in handling on-site issues",
      },
      {
        code: "B7",
        category: "B",
        textId: "Komunikasi dan pelaporan progres",
        textEn: "Communication and progress reporting",
      },
      {
        code: "B8",
        category: "B",
        textId: "Budaya K3L PT Len Railway Systems",
        textEn: "HSE (K3L) culture of PT Len Railway Systems",
      },
      {
        code: "B9",
        category: "B",
        textId: "Kelengkapan dan kepatuhan penggunaan APD",
        textEn: "Completeness and compliance with PPE usage",
      },
      {
        code: "B10",
        category: "B",
        textId: "Sosialisasi aturan K3L di lokasi kerja",
        textEn: "Dissemination of HSE regulations at the work site",
      },
      {
        code: "B11",
        category: "B",
        textId: "Kompetensi K3L personil PT Len Railway Systems",
        textEn: "HSE competence of PT Len Railway Systems personnel",
      },
    ],
  },
  {
    code: "C",
    nameId: "Masa Pemeliharaan",
    nameEn: "Maintenance Period",
    descriptionId:
      "Evaluasi keandalan fungsi produk, kemudahan operasi & pemeliharaan, respon after sales, dan durabilitas produk.",
    descriptionEn:
      "Evaluation of product functional reliability, ease of operation & maintenance, after-sales responsiveness, and product durability.",
    indicators: [
      {
        code: "C1",
        category: "C",
        textId: "Fungsi produk sesuai harapan",
        textEn: "Product functionality as expected",
      },
      {
        code: "C2",
        category: "C",
        textId: "Kemudahan dalam pengoperasian produk",
        textEn: "Ease of product operation",
      },
      {
        code: "C3",
        category: "C",
        textId: "Kemudahan proses pemeliharaan",
        textEn: "Ease of maintenance process",
      },
      {
        code: "C4",
        category: "C",
        textId: "Respon dan kecepatan layanan after sales",
        textEn: "Responsiveness and promptness of after-sales service",
      },
      {
        code: "C5",
        category: "C",
        textId: "Ketahanan/durabilitas produk",
        textEn: "Product durability and reliability",
      },
    ],
  },
] as const;

export const ALL_SURVEY_INDICATORS: readonly SurveyIndicatorDefinition[] =
  SURVEY_CATEGORIES.flatMap((category) => category.indicators);

export const CSI_QUALITY_TIERS = [
  { minPct: 81.25, code: "SANGAT_PUAS", labelId: "Sangat Puas", labelEn: "Very Satisfied" },
  { minPct: 62.5, code: "PUAS", labelId: "Puas", labelEn: "Satisfied" },
  { minPct: 43.75, code: "CUKUP", labelId: "Cukup", labelEn: "Fair" },
  { minPct: 0, code: "KURANG", labelId: "Kurang", labelEn: "Poor" },
] as const;
