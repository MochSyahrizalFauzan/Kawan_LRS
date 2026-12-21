import { COMPANY_NAME, SMAP_ISO_37001_URL } from "@kawan-lrs/shared";
import { EmailEventType } from "@prisma/client";
import { getWibTimestampParts } from "../auth-security/index.js";

export type NotificationEventName =
  | "SURVEY_NEW"
  | "SURVEY_SUBMITTED"
  | "SURVEY_LOW_SCORE"
  | "COMPLAINT_NEW"
  | "COMPLAINT_SUBMITTED"
  | "TEST_EMAIL"
  | "SLA_BREACH_ALERT";

export function mapEventNameToPrismaEnum(eventName: NotificationEventName): EmailEventType {
  switch (eventName) {
    case "SURVEY_NEW":
    case "SURVEY_SUBMITTED":
      return EmailEventType.SURVEY_SUBMITTED;
    case "SURVEY_LOW_SCORE":
      return EmailEventType.SURVEY_LOW_SCORE;
    case "COMPLAINT_NEW":
    case "COMPLAINT_SUBMITTED":
      return EmailEventType.COMPLAINT_SUBMITTED;
    case "TEST_EMAIL":
      return EmailEventType.TEST_EMAIL;
    case "SLA_BREACH_ALERT":
      return EmailEventType.SLA_BREACH_ALERT;
  }
}

export interface RenderedEmailTemplate {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly payloadSummary: string;
}

export interface NotificationTemplatePayload {
  readonly referenceNo?: string;
  readonly projectName?: string;
  readonly projectCode?: string;
  readonly respondentName?: string;
  readonly categoryCode?: string;
  readonly lowScoreItems?: readonly {
    readonly indicatorCode: string;
    readonly satisfactionScore: number;
    readonly reason?: string | null;
  }[];
  readonly ticketNo?: string;
  readonly reporterName?: string;
  readonly complaintType?: string;
  readonly description?: string;
  readonly status?: string;
  readonly slaDueAtWib?: string;
  readonly overdueHours?: number;
  readonly driver?: string;
  readonly recipientName?: string;
  readonly timestampWib?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapEmailLayout(title: string, badge: string, bodyHtml: string, timestampWib: string): string {
  return [
    "<!DOCTYPE html>",
    '<html lang="id"><body style="font-family:Segoe UI,Arial,sans-serif;background:#f4f6f9;margin:0;padding:24px;color:#0f172a;">',
    '<div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">',
    '<div style="background:#003B73;color:#ffffff;padding:18px 24px;">',
    `<div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.85;">${escapeHtml(badge)}</div>`,
    `<h1 style="margin:6px 0 0;font-size:18px;font-weight:700;">${escapeHtml(title)}</h1>`,
    "</div>",
    `<div style="padding:20px 24px;font-size:14px;line-height:1.6;">${bodyHtml}</div>`,
    '<div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;font-size:12px;color:#475569;">',
    `<div><strong>KAWAN LRS</strong> — ${escapeHtml(COMPANY_NAME)}</div>`,
    `<div>Waktu sistem: ${escapeHtml(timestampWib)} · Komitmen SMAP ISO 37001: <a href="${SMAP_ISO_37001_URL}" style="color:#003B73;">${SMAP_ISO_37001_URL}</a></div>`,
    "</div></div></body></html>",
  ].join("");
}

/**
 * Merender subject, HTML aman anti-XSS, plain text, dan payloadSummary untuk 5 event notifikasi.
 */
export function renderNotificationEmail(
  eventName: NotificationEventName,
  payload: NotificationTemplatePayload,
): RenderedEmailTemplate {
  const prismaEvent = mapEventNameToPrismaEnum(eventName);
  const timestampWib = payload.timestampWib ?? getWibTimestampParts(new Date()).isoWib;
  const project = payload.projectName?.trim() || "Survei Umum (Non-Kontrak)";

  if (prismaEvent === EmailEventType.SURVEY_SUBMITTED) {
    const respondent = payload.respondentName?.trim() || "Responden";
    const category = payload.categoryCode?.trim() || "-";
    const subject = `[KAWAN LRS] Survei Kepuasan Baru — ${project}`;
    const bodyHtml = [
      "<p>Survei Kepuasan Pelanggan (FRM-QOP-06-02) baru telah diterima:</p>",
      "<ul>",
      `<li><strong>No. Referensi:</strong> ${escapeHtml(payload.referenceNo ?? "-")}</li>`,
      `<li><strong>Proyek:</strong> ${escapeHtml(project)}</li>`,
      `<li><strong>Kategori:</strong> ${escapeHtml(category)}</li>`,
      `<li><strong>Responden:</strong> ${escapeHtml(respondent)}</li>`,
      "</ul>",
    ].join("");
    const text = `Survei Kepuasan Baru (${payload.referenceNo ?? "-"}) — Proyek: ${project}, Kategori: ${category}, Responden: ${respondent} (${timestampWib}).`;
    return {
      subject,
      html: wrapEmailLayout("Survei Kepuasan Baru", "KAWAN LRS · Notifikasi Survei", bodyHtml, timestampWib),
      text,
      payloadSummary: `${project} · Kat ${category} · ${respondent}`,
    };
  }

  if (prismaEvent === EmailEventType.SURVEY_LOW_SCORE) {
    const respondent = payload.respondentName?.trim() || "Responden";
    const category = payload.categoryCode?.trim() || "-";
    const lowItems = payload.lowScoreItems ?? [];
    const subject = `[KAWAN LRS · ALERT Skor < 4] ${project}`;
    const itemsHtml = lowItems
      .map(
        (item) =>
          `<li><strong>${escapeHtml(item.indicatorCode)}</strong> (Skor: ${item.satisfactionScore}/5): ${escapeHtml(item.reason?.trim() || "-")}</li>`,
      )
      .join("");
    const bodyHtml = [
      `<p>Terdeteksi <strong>${lowItems.length} indikator berskor kepuasan &lt; 4</strong> yang memerlukan perhatian segera:</p>`,
      "<ul>",
      `<li><strong>No. Referensi:</strong> ${escapeHtml(payload.referenceNo ?? "-")}</li>`,
      `<li><strong>Proyek:</strong> ${escapeHtml(project)}</li>`,
      `<li><strong>Kategori:</strong> ${escapeHtml(category)}</li>`,
      `<li><strong>Responden:</strong> ${escapeHtml(respondent)}</li>`,
      "</ul>",
      itemsHtml ? `<p><strong>Rincian Indikator Skor Rendah:</strong></p><ul>${itemsHtml}</ul>` : "",
    ].join("");
    const text = `ALERT Skor < 4 (${lowItems.length} indikator) — Ref: ${payload.referenceNo ?? "-"}, Proyek: ${project}, Responden: ${respondent} (${timestampWib}).`;
    return {
      subject,
      html: wrapEmailLayout("Alert Skor Kepuasan < 4", "KAWAN LRS · Peringatan Mutu", bodyHtml, timestampWib),
      text,
      payloadSummary: `${project} · Kat ${category} · ${respondent} (Skor < 4: ${lowItems.length} indikator)`,
    };
  }

  if (prismaEvent === EmailEventType.COMPLAINT_SUBMITTED) {
    const ticketNo = payload.ticketNo ?? payload.referenceNo ?? "-";
    const reporter = payload.reporterName?.trim() || "Pelapor";
    const type = payload.complaintType?.trim() || "TEKNIS";
    const desc = payload.description?.trim() || "-";
    const subject = `[KAWAN LRS · Keluhan Baru] ${project} (${ticketNo})`;
    const bodyHtml = [
      "<p>Laporan keluhan pelanggan baru telah masuk dan membuka target SLA 48 jam WIB:</p>",
      "<ul>",
      `<li><strong>No. Tiket:</strong> ${escapeHtml(ticketNo)}</li>`,
      `<li><strong>Proyek / Unit:</strong> ${escapeHtml(project)}</li>`,
      `<li><strong>Pelapor:</strong> ${escapeHtml(reporter)}</li>`,
      `<li><strong>Klasifikasi:</strong> ${escapeHtml(type)}</li>`,
      `<li><strong>Batas SLA 48 Jam (WIB):</strong> ${escapeHtml(payload.slaDueAtWib ?? "-")}</li>`,
      "</ul>",
      `<p><strong>Uraian Kendala:</strong><br/>${escapeHtml(desc)}</p>`,
    ].join("");
    const text = `Keluhan Baru ${ticketNo} — Proyek: ${project}, Pelapor: ${reporter}, Jenis: ${type}, SLA: ${payload.slaDueAtWib ?? "-"}. Uraian: ${desc}`;
    return {
      subject,
      html: wrapEmailLayout("Keluhan Pelanggan Baru", "KAWAN LRS · Tiket SLA 48 Jam", bodyHtml, timestampWib),
      text,
      payloadSummary: `${ticketNo} · ${project} · ${type} · ${desc.slice(0, 80)}`,
    };
  }

  if (prismaEvent === EmailEventType.SLA_BREACH_ALERT) {
    const ticketNo = payload.ticketNo ?? payload.referenceNo ?? "-";
    const status = payload.status ?? "OPEN";
    const overdue = payload.overdueHours !== undefined ? `${payload.overdueHours.toFixed(1)} jam` : "melewati batas";
    const subject = `[KAWAN LRS · ESKALASI SLA 48 JAM] ${ticketNo} — ${project}`;
    const bodyHtml = [
      "<p>Tiket keluhan berikut telah <strong>melewati batas SLA 48 jam WIB</strong> dan belum berstatus Resolved:</p>",
      "<ul>",
      `<li><strong>No. Tiket:</strong> ${escapeHtml(ticketNo)}</li>`,
      `<li><strong>Proyek:</strong> ${escapeHtml(project)}</li>`,
      `<li><strong>Status Saat Ini:</strong> ${escapeHtml(status)}</li>`,
      `<li><strong>Batas SLA (WIB):</strong> ${escapeHtml(payload.slaDueAtWib ?? "-")}</li>`,
      `<li><strong>Keterlambatan:</strong> ${escapeHtml(overdue)}</li>`,
      "</ul>",
      payload.description
        ? `<p><strong>Ringkasan Keluhan:</strong><br/>${escapeHtml(payload.description)}</p>`
        : "",
    ].join("");
    const text = `ESKALASI SLA 48 JAM: Tiket ${ticketNo} (${project}) berstatus ${status}, melewati batas SLA ${payload.slaDueAtWib ?? "-"} (${overdue}).`;
    return {
      subject,
      html: wrapEmailLayout("Eskalasi Pelanggaran SLA 48 Jam", "KAWAN LRS · Monitoring SLA", bodyHtml, timestampWib),
      text,
      payloadSummary: `SLA Breach ${ticketNo} · ${project} · ${status} (${overdue})`,
    };
  }

  // TEST_EMAIL
  const driver = payload.driver ?? "log";
  const recipientName = payload.recipientName ?? "Admin";
  const subject = "[KAWAN LRS] Uji Coba Notifikasi Email Aktif";
  const bodyHtml = [
    `<p>Halo <strong>${escapeHtml(recipientName)}</strong>,</p>`,
    `<p>Ini adalah email uji coba otomatis dari sistem <strong>KAWAN LRS (${escapeHtml(COMPANY_NAME)})</strong> menggunakan driver <code>${escapeHtml(driver)}</code>.</p>`,
  ].join("");
  const text = `Halo ${recipientName}, ini adalah email uji coba otomatis dari KAWAN LRS (${COMPANY_NAME}) menggunakan driver ${driver} pada ${timestampWib}.`;
  return {
    subject,
    html: wrapEmailLayout("Uji Coba Notifikasi Email", "KAWAN LRS · Uji Koneksi Mailer", bodyHtml, timestampWib),
    text,
    payloadSummary: `Uji coba pengiriman ke ${recipientName} (driver=${driver})`,
  };
}
