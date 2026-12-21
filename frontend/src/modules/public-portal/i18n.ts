import type { Language } from "@kawan-lrs/shared";

export interface PublicPortalCopy {
  readonly headerSubtitle: string;
  readonly internalPortal: string;
  readonly backToGateway: string;
  readonly gatewayTagline: string;
  readonly gatewayDescription: string;
  readonly surveyCtaTitle: string;
  readonly surveyCtaDesc: string;
  readonly complaintCtaTitle: string;
  readonly complaintCtaDesc: string;
  readonly qrActiveBadge: string;
  readonly qrLockedNote: (cat: string) => string;
  readonly qrOpenNote: string;
  readonly smapTitle: string;
  readonly smapSubtitle: string;
  readonly smapCta: string;
  // Survey
  readonly surveyHeaderBadge: string;
  readonly surveyTitle: string;
  readonly surveySubtitle: string;
  readonly selectCategoryHeading: string;
  readonly respondentSectionHeading: string;
  readonly anonymousToggle: string;
  readonly clientNameLabel: string;
  readonly clientInstitutionLabel: string;
  readonly clientSectionLabel: string;
  readonly clientRoleLabel: string;
  readonly clientPhoneLabel: string;
  readonly clientEmailLabel: string;
  readonly projectLabel: string;
  readonly projectGeneralOption: string;
  readonly customProjectPlaceholder: string;
  readonly scaleGuideLow: string;
  readonly scaleGuideNeutral: string;
  readonly scaleGuideHigh: string;
  readonly importanceLabel: string;
  readonly satisfactionLabel: string;
  readonly lowScoreReasonLabel: string;
  readonly lowScoreReasonPlaceholder: string;
  readonly lowScoreReasonHint: (count: number, min: number) => string;
  readonly generalNotesLabel: string;
  readonly generalNotesPlaceholder: string;
  readonly consentLabel: string;
  readonly submitSurveyBtn: string;
  readonly submittingBtn: string;
  readonly draftRestoredBadge: string;
  // Complaint
  readonly complaintHeaderBadge: string;
  readonly complaintTitle: string;
  readonly complaintSubtitle: string;
  readonly oneWayNotice: string;
  readonly reporterNameLabel: string;
  readonly reporterCompanyLabel: string;
  readonly reporterContactLabel: string;
  readonly complaintTypeLabel: string;
  readonly complaintTypeTeknis: string;
  readonly complaintTypeNonTeknis: string;
  readonly urgencyLabel: string;
  readonly complaintTitleLabel: string;
  readonly complaintDescLabel: string;
  readonly attachmentsLabel: string;
  readonly attachmentsHint: string;
  readonly submitComplaintBtn: string;
}

const ID_COPY: PublicPortalCopy = {
  headerSubtitle: "Portal Kepuasan & Keluhan Pelanggan",
  internalPortal: "Portal Internal",
  backToGateway: "← Kembali ke Gerbang",
  gatewayTagline: "Kepuasan, Aspirasi, Wahana, Aduan dan Layanan LRS",
  gatewayDescription:
    "Silakan pilih layanan di bawah ini untuk menyampaikan penilaian kepuasan pelanggan (FRM-QOP-06-02) maupun laporan keluhan kepada PT Len Railway Systems tanpa perlu login.",
  surveyCtaTitle: "Survei Kepuasan Pelanggan",
  surveyCtaDesc: "Evaluasi layanan & dukungan, pelaksanaan proyek, dan masa pemeliharaan (FRM-QOP-06-02).",
  complaintCtaTitle: "Laporan Keluhan Pelanggan",
  complaintCtaDesc: "Sampaikan kendala teknis atau layanan secara satu arah dengan jaminan tindak lanjut SLA 48 jam.",
  qrActiveBadge: "Konteks QR Proyek Terdeteksi",
  qrLockedNote: (cat) => `Tautan ini dikhususkan untuk Survei Kategori ${cat} (langsung terbuka saat masuk survei).`,
  qrOpenNote: "Anda dapat memilih kategori survei A, B, atau C maupun menyampaikan laporan keluhan.",
  smapTitle: "Sistem Manajemen Anti Penyuapan (SMAP ISO 37001)",
  smapSubtitle: "PT Len Railway Systems berkomitmen penuh terhadap integritas dan layanan bebas penyuapan.",
  smapCta: "Lihat Komitmen",
  // Survey
  surveyHeaderBadge: "FRM-QOP-06-02 • Survei Kepuasan Pelanggan",
  surveyTitle: "Formulir Survei Kepuasan Pelanggan",
  surveySubtitle: "Berikan penilaian Tingkat Kepentingan & Tingkat Kepuasan pada skala 1–5 untuk setiap indikator.",
  selectCategoryHeading: "1. Pilih Kategori Survei",
  respondentSectionHeading: "Identitas Responden & Proyek",
  anonymousToggle: "Kirim secara Anonim (tercatat sebagai NN)",
  clientNameLabel: "Nama Lengkap Responden",
  clientInstitutionLabel: "Instansi / Perusahaan",
  clientSectionLabel: "Bagian / Divisi (Opsional)",
  clientRoleLabel: "Jabatan (Opsional)",
  clientPhoneLabel: "No. Telepon / WhatsApp (Opsional)",
  clientEmailLabel: "Email (Opsional)",
  projectLabel: "Proyek Terkait",
  projectGeneralOption: "Umum / Non-Kontrak (Isi Manual di Bawah)",
  customProjectPlaceholder: "Tuliskan nama proyek atau layanan (opsional)",
  scaleGuideLow: "1–2: Kurang Puas / Tidak Penting",
  scaleGuideNeutral: "3: Cukup / Netral",
  scaleGuideHigh: "4–5: Puas / Sangat Penting",
  importanceLabel: "Tingkat Kepentingan (I)",
  satisfactionLabel: "Tingkat Kepuasan (S)",
  lowScoreReasonLabel: "Alasan Wajib (Skor Kepuasan < 4)",
  lowScoreReasonPlaceholder: "Jelaskan kendala atau hal yang perlu kami perbaiki (minimal 10 karakter)...",
  lowScoreReasonHint: (count, min) =>
    count >= min
      ? `✓ Alasan terpenuhi (${count} karakter)`
      : `Wajib diisi minimal ${min} karakter (${count}/${min})`,
  generalNotesLabel: "Saran & Masukan Umum (Opsional)",
  generalNotesPlaceholder: "Tuliskan apresiasi, saran perbaikan, atau catatan tambahan untuk tim kami...",
  consentLabel:
    "Saya menyetujui data yang saya kirimkan diproses oleh PT Len Railway Systems untuk keperluan evaluasi mutu dan tindak lanjut layanan sesuai ketentuan perlindungan data pribadi (UU PDP).",
  submitSurveyBtn: "Kirim Survei Kepuasan",
  submittingBtn: "Mengirim...",
  draftRestoredBadge: "Draf pengisian otomatis tersimpan lokal",
  // Complaint
  complaintHeaderBadge: "Layanan Keluhan Satu Arah • SLA 48 Jam",
  complaintTitle: "Formulir Laporan Keluhan Pelanggan",
  complaintSubtitle:
    "Laporkan kendala teknis maupun non-teknis terkait produk, layanan, atau pelaksanaan proyek PT Len Railway Systems.",
  oneWayNotice:
    "Laporan ini bersifat satu arah untuk mempercepat penanganan internal (SLA 48 jam WIB). Tim kami akan menghubungi Anda melalui kontak yang dicantumkan.",
  reporterNameLabel: "Nama Lengkap Pelapor",
  reporterCompanyLabel: "Instansi / Perusahaan (Opsional)",
  reporterContactLabel: "Kontak Aktif (Email atau No. WA/Telepon)",
  complaintTypeLabel: "Klasifikasi Keluhan",
  complaintTypeTeknis: "Teknis (Produk / Sistem / Lapangan)",
  complaintTypeNonTeknis: "Non-Teknis (Administrasi / Komunikasi / Layanan)",
  urgencyLabel: "Tingkat Urgensi",
  complaintTitleLabel: "Judul Singkat Keluhan",
  complaintDescLabel: "Uraian Lengkap Kendala",
  attachmentsLabel: "Lampiran Bukti Pendukung (Opsional)",
  attachmentsHint: "Format JPG, PNG, atau PDF asli. Maksimal 3 berkas, maksimal 5 MB per berkas.",
  submitComplaintBtn: "Kirim Laporan Keluhan",
};

const EN_COPY: PublicPortalCopy = {
  headerSubtitle: "Customer Satisfaction & Complaints Portal",
  internalPortal: "Internal Portal",
  backToGateway: "← Back to Gateway",
  gatewayTagline: "Customer Satisfaction, Feedback & Complaints Portal",
  gatewayDescription:
    "Select a service below to submit your customer satisfaction survey (FRM-QOP-06-02) or report a concern to PT Len Railway Systems — no login required.",
  surveyCtaTitle: "Customer Satisfaction Survey",
  surveyCtaDesc: "Evaluate services & support, project execution, and maintenance period (FRM-QOP-06-02).",
  complaintCtaTitle: "Submit a Customer Complaint",
  complaintCtaDesc: "Report technical or service issues one-way with our 48-hour internal SLA commitment.",
  qrActiveBadge: "Project QR Context Active",
  qrLockedNote: (cat) => `This link is pre-configured for Survey Category ${cat} (opens directly in the survey form).`,
  qrOpenNote: "You may select survey category A, B, or C, or submit a customer complaint.",
  smapTitle: "Anti-Bribery Management System (SMAP ISO 37001)",
  smapSubtitle: "PT Len Railway Systems is fully committed to integrity and bribery-free service delivery.",
  smapCta: "Learn More",
  // Survey
  surveyHeaderBadge: "FRM-QOP-06-02 • Customer Satisfaction Survey",
  surveyTitle: "Customer Satisfaction Survey Form",
  surveySubtitle: "Rate both Importance and Satisfaction on a 1–5 scale for every indicator.",
  selectCategoryHeading: "1. Select Survey Category",
  respondentSectionHeading: "Respondent & Project Details",
  anonymousToggle: "Submit anonymously (recorded as NN)",
  clientNameLabel: "Respondent Full Name",
  clientInstitutionLabel: "Organization / Company",
  clientSectionLabel: "Department / Section (Optional)",
  clientRoleLabel: "Job Title (Optional)",
  clientPhoneLabel: "Phone / WhatsApp (Optional)",
  clientEmailLabel: "Email (Optional)",
  projectLabel: "Related Project",
  projectGeneralOption: "General / Non-Contract (Type Below)",
  customProjectPlaceholder: "Enter project or service name (optional)",
  scaleGuideLow: "1–2: Dissatisfied / Not Important",
  scaleGuideNeutral: "3: Neutral / Fair",
  scaleGuideHigh: "4–5: Satisfied / Very Important",
  importanceLabel: "Importance (I)",
  satisfactionLabel: "Satisfaction (S)",
  lowScoreReasonLabel: "Required Reason (Satisfaction Score < 4)",
  lowScoreReasonPlaceholder: "Please describe the issue or area for improvement (minimum 10 characters)...",
  lowScoreReasonHint: (count, min) =>
    count >= min
      ? `✓ Reason complete (${count} chars)`
      : `Minimum ${min} characters required (${count}/${min})`,
  generalNotesLabel: "General Suggestions & Notes (Optional)",
  generalNotesPlaceholder: "Share appreciation, suggestions, or additional comments for our team...",
  consentLabel:
    "I agree that the information submitted may be processed by PT Len Railway Systems for quality evaluation and service follow-up in accordance with personal data protection regulations.",
  submitSurveyBtn: "Submit Satisfaction Survey",
  submittingBtn: "Submitting...",
  draftRestoredBadge: "Draft auto-saved locally",
  // Complaint
  complaintHeaderBadge: "One-Way Complaint Channel • 48-Hour SLA",
  complaintTitle: "Customer Complaint Report Form",
  complaintSubtitle:
    "Report technical or non-technical concerns regarding PT Len Railway Systems products, services, or project execution.",
  oneWayNotice:
    "This is a one-way report channel designed for fast internal resolution (48-hour WIB SLA). Our team will follow up via the contact details you provide.",
  reporterNameLabel: "Reporter Full Name",
  reporterCompanyLabel: "Organization / Company (Optional)",
  reporterContactLabel: "Active Contact (Email or Phone/WA)",
  complaintTypeLabel: "Complaint Classification",
  complaintTypeTeknis: "Technical (Product / System / On-Site)",
  complaintTypeNonTeknis: "Non-Technical (Admin / Communication / Service)",
  urgencyLabel: "Urgency Level",
  complaintTitleLabel: "Brief Issue Title",
  complaintDescLabel: "Detailed Description",
  attachmentsLabel: "Supporting Attachments (Optional)",
  attachmentsHint: "Original JPG, PNG, or PDF only. Maximum 3 files, up to 5 MB per file.",
  submitComplaintBtn: "Submit Complaint Report",
};

export function getPublicPortalCopy(lang: Language): PublicPortalCopy {
  return lang === "en" ? EN_COPY : ID_COPY;
}
