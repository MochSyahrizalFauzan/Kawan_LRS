import { QrCategoryMode, QrLinkType, type PrismaClient } from "@prisma/client";
import {
  cleanText,
  parseCategoryCode,
  safeNonNegInt,
  safeParseDate,
  type LegacyQrRecordRaw,
  type LegacyRecipientRaw,
  type NormalizedLegacyPersonnel,
  type NormalizedLegacyProject,
} from "./readers.js";

export async function upsertLegacyProjects(params: {
  readonly db: PrismaClient;
  readonly projects: ReadonlyMap<string, NormalizedLegacyProject>;
  readonly dryRun: boolean;
}): Promise<{
  readonly count: number;
  readonly projectIdByCode: Map<string, string>;
  readonly projectIdByName: Map<string, string>;
}> {
  const projectIdByCode = new Map<string, string>();
  const projectIdByName = new Map<string, string>();
  let count = 0;

  if (!params.dryRun) {
    const existing = await params.db.project.findMany({ select: { id: true, code: true, name: true } });
    for (const p of existing) {
      projectIdByCode.set(p.code.toLowerCase(), p.id);
      projectIdByName.set(p.name.toLowerCase(), p.id);
    }
  }

  for (const proj of params.projects.values()) {
    if (params.dryRun) {
      count += 1;
      continue;
    }
    const existingId =
      projectIdByCode.get(proj.code.toLowerCase()) ?? projectIdByName.get(proj.name.toLowerCase());
    if (existingId) {
      count += 1;
      continue;
    }
    const saved = await params.db.project.upsert({
      where: { code: proj.code },
      update: {},
      create: {
        code: proj.code,
        name: proj.name,
        clientName: proj.clientName,
        contractNumber: proj.contractNumber,
        targetRespondentCount: proj.targetRespondentCount,
        status: proj.status,
        source: "LEGACY_JSON",
      },
      select: { id: true, code: true, name: true },
    });
    projectIdByCode.set(saved.code.toLowerCase(), saved.id);
    projectIdByName.set(saved.name.toLowerCase(), saved.id);
    count += 1;
  }

  return { count, projectIdByCode, projectIdByName };
}

export async function upsertLegacyPersonnel(params: {
  readonly db: PrismaClient;
  readonly personnel: ReadonlyMap<string, NormalizedLegacyPersonnel>;
  readonly dryRun: boolean;
}): Promise<{
  readonly count: number;
  readonly personnelIdByName: Map<string, string>;
}> {
  const personnelIdByName = new Map<string, string>();
  let count = 0;

  if (!params.dryRun) {
    const existing = await params.db.personnel.findMany({
      select: { id: true, name: true, employeeCode: true },
    });
    for (const p of existing) {
      personnelIdByName.set(p.name.toLowerCase(), p.id);
    }
  }

  for (const person of params.personnel.values()) {
    if (params.dryRun || personnelIdByName.has(person.name.toLowerCase())) {
      count += 1;
      continue;
    }
    const saved = await params.db.personnel.upsert({
      where: { employeeCode: person.employeeCode },
      update: {},
      create: {
        employeeCode: person.employeeCode,
        name: person.name,
        division: person.division,
        whatsapp: person.whatsapp,
        email: person.email,
        isActive: person.isActive,
      },
      select: { id: true, name: true },
    });
    personnelIdByName.set(saved.name.toLowerCase(), saved.id);
    count += 1;
  }

  return { count, personnelIdByName };
}

export async function upsertLegacyQrLinks(params: {
  readonly db: PrismaClient;
  readonly qrEntries: readonly LegacyQrRecordRaw[];
  readonly projectIdByCode: ReadonlyMap<string, string>;
  readonly projectIdByName: ReadonlyMap<string, string>;
  readonly personnelIdByName: ReadonlyMap<string, string>;
  readonly dryRun: boolean;
}): Promise<number> {
  let count = 0;

  for (const rec of params.qrEntries) {
    const shortCode = cleanText(rec.short_code, 32);
    if (!shortCode) continue;

    if (params.dryRun) {
      count += 1;
      continue;
    }

    const existingByShort = await params.db.qrLink.findUnique({
      where: { shortCode },
      select: { id: true },
    });
    if (existingByShort) {
      // Idempoten & non-destruktif: jangan menimpa QR eksisting (termasuk qr-general)
      count += 1;
      continue;
    }

    const modeStr = String(rec.mode ?? rec.qr_type ?? rec.type ?? "project").toLowerCase();
    const isGeneral = modeStr === "general" || shortCode === "qr-general";
    const lockedCat = parseCategoryCode(rec.category_id ?? rec.category);
    const categoryMode = lockedCat ? QrCategoryMode.LOCKED : QrCategoryMode.OPEN;

    const projCode = cleanText(rec.project_code ?? rec.contract_number, 64);
    const projName = cleanText(rec.project_name ?? rec.project, 191);
    const resolvedProjectId = isGeneral
      ? null
      : (projCode ? params.projectIdByCode.get(projCode.toLowerCase()) : undefined) ??
        (projName ? params.projectIdByName.get(projName.toLowerCase()) : undefined) ??
        null;

    const picName = cleanText(rec.personnel_name ?? rec.pic_name ?? rec.personnel, 150);
    const resolvedPersonnelId = picName ? (params.personnelIdByName.get(picName.toLowerCase()) ?? null) : null;

    const qrCodeLabel = cleanText(rec.qr_id, 64) ?? `QR-LEG-${shortCode.toUpperCase()}`;
    const labelExists = await params.db.qrLink.findUnique({
      where: { qrCodeLabel },
      select: { id: true },
    });
    const safeLabel = labelExists ? `${qrCodeLabel}-${shortCode.slice(0, 6).toUpperCase()}` : qrCodeLabel;

    await params.db.qrLink.create({
      data: {
        shortCode,
        qrCodeLabel: safeLabel,
        title: cleanText(rec.title, 191) ?? projName ?? `QR ${shortCode}`,
        type: isGeneral ? QrLinkType.GENERAL : QrLinkType.PROJECT,
        categoryMode,
        lockedCategory: lockedCat,
        projectId: resolvedProjectId,
        personnelId: resolvedPersonnelId,
        prefillClientName: cleanText(rec.respondent_name ?? rec.client_name, 150),
        prefillClientInstitution: cleanText(rec.client_institution, 191),
        prefillClientRole: cleanText(rec.client_role, 150),
        prefillClientPhone: cleanText(rec.client_phone, 32),
        expiryPreset: cleanText(rec.expiry_preset, 32) ?? (isGeneral ? "never" : "custom"),
        expiresAt: safeParseDate(rec.expires_at),
        revokedAt: rec.is_revoked === true ? new Date() : null,
        revokedReason: cleanText(rec.revoked_reason, 500),
        openCount: safeNonNegInt(rec.open_count),
        submitCount: safeNonNegInt(rec.submit_count),
        lastOpenedAt: safeParseDate(rec.last_opened_at),
        lastSubmittedAt: safeParseDate(rec.last_submitted_at),
        lastDevice: cleanText(rec.last_device, 64),
      },
    });
    count += 1;
  }

  return count;
}

export async function upsertLegacyRecipients(params: {
  readonly db: PrismaClient;
  readonly recipients: readonly LegacyRecipientRaw[];
  readonly dryRun: boolean;
}): Promise<number> {
  let count = 0;

  for (const item of params.recipients) {
    const email = cleanText(item.email, 191)?.toLowerCase();
    const name = cleanText(item.name, 150);
    if (!email || !name || !email.includes("@")) continue;

    if (params.dryRun) {
      count += 1;
      continue;
    }

    const payload = {
      name,
      isActive: item.is_active !== false,
      notifySurvey: item.notify_survey !== false,
      notifyLowScore: item.notify_low_score !== false,
      notifyComplaint: item.notify_complaint !== false,
      notes: cleanText(item.notes, 500),
    };

    await params.db.notificationRecipient.upsert({
      where: { email },
      update: payload,
      create: { email, ...payload },
    });
    count += 1;
  }

  return count;
}
