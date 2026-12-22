import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { ProjectStatus, SurveyCategoryCode } from "@prisma/client";

export interface LegacyMigrationSummary {
  readonly sourceDir: string;
  readonly dryRun: boolean;
  readonly skippedMissingDir: boolean;
  readonly projectsUpserted: number;
  readonly personnelUpserted: number;
  readonly qrLinksUpserted: number;
  readonly recipientsUpserted: number;
  readonly warnings: readonly string[];
}

export interface LegacyRecipientRaw {
  readonly name?: unknown;
  readonly email?: unknown;
  readonly is_active?: unknown;
  readonly notify_survey?: unknown;
  readonly notify_low_score?: unknown;
  readonly notify_complaint?: unknown;
  readonly notes?: unknown;
}

export interface LegacyQrRecordRaw {
  readonly short_code?: unknown;
  readonly qr_id?: unknown;
  readonly title?: unknown;
  readonly project_name?: unknown;
  readonly project?: unknown;
  readonly project_code?: unknown;
  readonly contract_number?: unknown;
  readonly client_name?: unknown;
  readonly respondent_name?: unknown;
  readonly client_institution?: unknown;
  readonly client_section?: unknown;
  readonly client_role?: unknown;
  readonly client_phone?: unknown;
  readonly pic_name?: unknown;
  readonly personnel_name?: unknown;
  readonly personnel?: unknown;
  readonly category?: unknown;
  readonly category_id?: unknown;
  readonly mode?: unknown;
  readonly qr_type?: unknown;
  readonly type?: unknown;
  readonly expiry_preset?: unknown;
  readonly expires_at?: unknown;
  readonly is_revoked?: unknown;
  readonly revoked_reason?: unknown;
  readonly open_count?: unknown;
  readonly submit_count?: unknown;
  readonly last_opened_at?: unknown;
  readonly last_submitted_at?: unknown;
  readonly last_device?: unknown;
}

interface LegacyProjectRaw {
  readonly code?: unknown;
  readonly name?: unknown;
  readonly client_name?: unknown;
  readonly clientName?: unknown;
  readonly contract_number?: unknown;
  readonly contractNumber?: unknown;
  readonly target_respondent_count?: unknown;
  readonly targetRespondentCount?: unknown;
  readonly status?: unknown;
}

interface LegacyPersonnelRaw {
  readonly employee_code?: unknown;
  readonly employeeCode?: unknown;
  readonly name?: unknown;
  readonly division?: unknown;
  readonly whatsapp?: unknown;
  readonly email?: unknown;
  readonly is_active?: unknown;
  readonly isActive?: unknown;
}

export interface NormalizedLegacyProject {
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly contractNumber: string | null;
  readonly targetRespondentCount: number;
  readonly status: ProjectStatus;
}

export interface NormalizedLegacyPersonnel {
  readonly employeeCode: string;
  readonly name: string;
  readonly division: string;
  readonly whatsapp: string | null;
  readonly email: string | null;
  readonly isActive: boolean;
}

export interface LegacyJsonBundle {
  readonly projects: Map<string, NormalizedLegacyProject>;
  readonly personnel: Map<string, NormalizedLegacyPersonnel>;
  readonly qrEntries: LegacyQrRecordRaw[];
  readonly recipients: LegacyRecipientRaw[];
  readonly warnings: string[];
}

export function cleanText(val: unknown, maxLen: number): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : null;
}

export function safeParseDate(val: unknown): Date | null {
  if (typeof val !== "string" || !val.trim()) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function safeNonNegInt(val: unknown): number {
  const n = typeof val === "number" ? val : Number.parseInt(String(val ?? "0"), 10);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

export function slugCode(prefix: string, name: string): string {
  const stem = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return `${prefix}-${stem || "ITEM"}`;
}

function readJsonFileSafe<T>(filePath: string, warnings: string[]): T | null {
  if (!existsSync(filePath)) return null;
  try {
    const raw = readFileSync(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch (err) {
    warnings.push(`Gagal membaca ${path.basename(filePath)}: ${(err as Error).message}`);
    return null;
  }
}

export function parseCategoryCode(raw: unknown): SurveyCategoryCode | null {
  if (typeof raw !== "string") return null;
  const upper = raw.trim().toUpperCase();
  if (upper === "A") return SurveyCategoryCode.A;
  if (upper === "B") return SurveyCategoryCode.B;
  if (upper === "C") return SurveyCategoryCode.C;
  return null;
}

function parseProjectStatus(raw: unknown): ProjectStatus {
  if (typeof raw !== "string") return ProjectStatus.ACTIVE;
  const upper = raw.trim().toUpperCase();
  if (upper === "COMPLETED") return ProjectStatus.COMPLETED;
  if (upper === "ARCHIVED") return ProjectStatus.ARCHIVED;
  return ProjectStatus.ACTIVE;
}

function extractQrProjectAndPersonnel(
  rec: LegacyQrRecordRaw,
  projects: Map<string, NormalizedLegacyProject>,
  personnel: Map<string, NormalizedLegacyPersonnel>,
): void {
  const modeStr = String(rec.mode ?? rec.qr_type ?? rec.type ?? "project").toLowerCase();
  const isGeneral = modeStr === "general" || cleanText(rec.short_code, 32) === "qr-general";

  if (!isGeneral) {
    const projName = cleanText(rec.project_name ?? rec.project, 191);
    const projCode = cleanText(rec.project_code ?? rec.contract_number, 64);
    const isValidProject = Boolean(projName && (!projCode || projCode.toUpperCase() !== "GENERAL"));
    if (isValidProject && projName) {
      const finalCode = projCode ?? slugCode("LEG-PRJ", projName);
      if (!projects.has(finalCode.toLowerCase())) {
        projects.set(finalCode.toLowerCase(), {
          code: finalCode,
          name: projName,
          clientName: cleanText(rec.client_institution, 191) ?? projName,
          contractNumber: cleanText(rec.contract_number, 100),
          targetRespondentCount: 5,
          status: ProjectStatus.ACTIVE,
        });
      }
    }
  }

  const picName = cleanText(rec.personnel_name ?? rec.pic_name ?? rec.personnel, 150);
  if (picName && picName.toLowerCase() !== "layanan umum lrs") {
    const empCode = slugCode("LEG-PIC", picName);
    if (!personnel.has(empCode.toLowerCase())) {
      personnel.set(empCode.toLowerCase(), {
        employeeCode: empCode,
        name: picName,
        division: "Divisi Operasional & Layanan LRS",
        whatsapp: null,
        email: null,
        isActive: true,
      });
    }
  }
}

export function readLegacyJsonBundle(sourceDir: string): LegacyJsonBundle {
  const warnings: string[] = [];
  const projects = new Map<string, NormalizedLegacyProject>();
  const personnel = new Map<string, NormalizedLegacyPersonnel>();

  const explicitProjects = readJsonFileSafe<LegacyProjectRaw[] | { projects?: LegacyProjectRaw[] }>(
    path.join(sourceDir, "kawan/projects.json"),
    warnings,
  );
  const projectList = Array.isArray(explicitProjects)
    ? explicitProjects
    : Array.isArray(explicitProjects?.projects)
      ? explicitProjects.projects
      : [];

  for (const item of projectList) {
    const name = cleanText(item.name, 191);
    if (!name) continue;
    const code = cleanText(item.code, 64) ?? slugCode("LEG-PRJ", name);
    projects.set(code.toLowerCase(), {
      code,
      name,
      clientName: cleanText(item.clientName ?? item.client_name, 191) ?? name,
      contractNumber: cleanText(item.contractNumber ?? item.contract_number, 100),
      targetRespondentCount: Math.max(
        1,
        safeNonNegInt(item.targetRespondentCount ?? item.target_respondent_count) || 5,
      ),
      status: parseProjectStatus(item.status),
    });
  }

  const explicitPersonnel = readJsonFileSafe<LegacyPersonnelRaw[] | { personnel?: LegacyPersonnelRaw[] }>(
    path.join(sourceDir, "kawan/personnel.json"),
    warnings,
  );
  const personnelList = Array.isArray(explicitPersonnel)
    ? explicitPersonnel
    : Array.isArray(explicitPersonnel?.personnel)
      ? explicitPersonnel.personnel
      : [];

  for (const item of personnelList) {
    const name = cleanText(item.name, 150);
    if (!name) continue;
    const employeeCode = cleanText(item.employeeCode ?? item.employee_code, 64) ?? slugCode("LEG-PIC", name);
    personnel.set(employeeCode.toLowerCase(), {
      employeeCode,
      name,
      division: cleanText(item.division, 150) ?? "Divisi Layanan & Proyek LRS",
      whatsapp: cleanText(item.whatsapp, 32),
      email: cleanText(item.email, 191)?.toLowerCase() ?? null,
      isActive: item.isActive !== false && item.is_active !== false,
    });
  }

  const qrRecordsRaw = readJsonFileSafe<Record<string, LegacyQrRecordRaw>>(
    path.join(sourceDir, "qr-link-registry/records.json"),
    warnings,
  );
  const qrEntries = qrRecordsRaw && typeof qrRecordsRaw === "object" ? Object.values(qrRecordsRaw) : [];

  for (const rec of qrEntries) {
    extractQrProjectAndPersonnel(rec, projects, personnel);
  }

  const recipientsRaw = readJsonFileSafe<{ recipients?: LegacyRecipientRaw[] } | LegacyRecipientRaw[]>(
    path.join(sourceDir, "kawan/notification_recipients.json"),
    warnings,
  );
  const recipients = Array.isArray(recipientsRaw)
    ? recipientsRaw
    : Array.isArray(recipientsRaw?.recipients)
      ? recipientsRaw.recipients
      : [];

  return { projects, personnel, qrEntries, recipients, warnings };
}
