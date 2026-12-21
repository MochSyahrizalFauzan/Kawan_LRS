import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  AUDIT_HARD_LOCKED_PERMISSIONS,
  COMPLAINT_SLA_HOURS,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_CATALOG,
  SMAP_ISO_37001_URL,
  SYSTEM_ROLES,
  SYSTEM_TIMEZONE,
} from "@kawan-lrs/shared";
import {
  buildDefaultSystemSettings,
  DEMO_PERSONNEL,
  DEMO_PROJECTS,
  hashSeedPassword,
  verifySeedPassword,
} from "../../prisma/seed.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(currentDir, "../../prisma/schema.prisma");
const schemaSource = readFileSync(schemaPath, "utf8");

function extractModelBlock(source: string, modelName: string): string {
  const regex = new RegExp(`model\\s+${modelName}\\s*\\{[\\s\\S]*?\\n\\}`, "m");
  const match = source.match(regex);
  assert.ok(match, `Model "${modelName}" must exist in schema.prisma`);
  return match[0];
}

describe("Fase 1A — Prisma MySQL 8 Schema Verification", () => {
  const expectedTables = [
    "roles",
    "permissions",
    "role_permissions",
    "users",
    "user_permission_overrides",
    "refresh_tokens",
    "projects",
    "personnel",
    "qr_links",
    "qr_scan_logs",
    "survey_responses",
    "survey_answers",
    "complaints",
    "complaint_attachments",
    "import_batches",
    "notification_recipients",
    "system_settings",
    "email_logs",
    "audit_logs",
  ] as const;

  it("uses MySQL provider and forbids PostgreSQL-only types", () => {
    assert.match(schemaSource, /datasource\s+db\s*\{[\s\S]*?provider\s*=\s*"mysql"/);
    assert.doesNotMatch(schemaSource, /@db\.Uuid\b/);
    assert.doesNotMatch(schemaSource, /@db\.Timestamptz\b/);
    assert.doesNotMatch(schemaSource, /\bString\[\]/);
    assert.doesNotMatch(schemaSource, /\bInt\[\]/);
  });

  it("declares all 19 normalized relational tables mapped in snake_case", () => {
    const mappedTables = [...schemaSource.matchAll(/@@map\("([a-z0-9_]+)"\)/g)].map((m) => m[1]);
    assert.equal(mappedTables.length, 19);
    for (const table of expectedTables) {
      assert.ok(mappedTables.includes(table), `Missing table mapping @@map("${table}")`);
    }
  });

  it("enforces nullable projectId & importBatchId with onDelete: Restrict on SurveyResponse and Complaint", () => {
    for (const modelName of ["SurveyResponse", "Complaint"] as const) {
      const block = extractModelBlock(schemaSource, modelName);
      assert.match(block, /projectId\s+String\?\s+@map\("project_id"\)\s+@db\.Char\(36\)/);
      assert.match(block, /importBatchId\s+String\?\s+@map\("import_batch_id"\)\s+@db\.Char\(36\)/);
      assert.match(block, /project\s+Project\?\s+@relation\([^)]*onDelete:\s*Restrict\)/);
      assert.match(block, /importBatch\s+ImportBatch\?\s+@relation\([^)]*onDelete:\s*Restrict\)/);
    }
  });

  it("uses @db.Text for long narrative, low-score reason, and RCA/CAPA columns", () => {
    const surveyAnswer = extractModelBlock(schemaSource, "SurveyAnswer");
    assert.match(surveyAnswer, /lowScoreReason\s+String\?\s+@map\("low_score_reason"\)\s+@db\.Text/);

    const complaint = extractModelBlock(schemaSource, "Complaint");
    assert.match(complaint, /description\s+String\s+@db\.Text/);
    assert.match(complaint, /rootCauseAnalysis\s+String\?\s+@map\("root_cause_analysis"\)\s+@db\.Text/);
    assert.match(complaint, /correctiveAction\s+String\?\s+@map\("corrective_action"\)\s+@db\.Text/);
    assert.match(complaint, /preventiveAction\s+String\?\s+@map\("preventive_action"\)\s+@db\.Text/);
  });

  it("keeps AuditLog append-only (no updatedAt column)", () => {
    const auditLog = extractModelBlock(schemaSource, "AuditLog");
    assert.match(auditLog, /createdAt\s+DateTime/);
    assert.doesNotMatch(auditLog, /\bupdatedAt\b/);
    assert.doesNotMatch(auditLog, /@updatedAt/);
  });
});

describe("Fase 1A — Idempotent Seed & RBAC Contract Verification", () => {
  it("enforces 5 standard roles, 31 permissions, and Audit Hard-Lock on survey.delete", () => {
    assert.equal(SYSTEM_ROLES.length, 5);
    assert.equal(PERMISSION_CATALOG.length, 31);
    assert.ok(AUDIT_HARD_LOCKED_PERMISSIONS.includes("survey.delete"));

    for (const role of SYSTEM_ROLES) {
      const rolePerms = DEFAULT_ROLE_PERMISSIONS[role.code];
      assert.ok(
        !rolePerms.includes("survey.delete"),
        `Audit Hard-Lock violated: role ${role.code} must never include survey.delete`,
      );
    }
  });

  it("hashes and verifies Super Admin password using salted scrypt", () => {
    const hash1 = hashSeedPassword("KawanLrs!2026");
    const hash2 = hashSeedPassword("KawanLrs!2026");

    assert.ok(hash1.startsWith("scrypt$"));
    assert.notEqual(hash1, hash2, "Each password hash must use a fresh random salt");
    assert.equal(verifySeedPassword("KawanLrs!2026", hash1), true);
    assert.equal(verifySeedPassword("KawanLrs!2026", hash2), true);
    assert.equal(verifySeedPassword("wrong-password", hash1), false);
    assert.equal(verifySeedPassword("KawanLrs!2026", "invalid-format"), false);
  });

  it("defines default system settings and unique prototype master data", () => {
    const settings = buildDefaultSystemSettings({});
    const settingsMap = new Map(settings.map((s) => [s.key, s.value]));

    assert.equal(settingsMap.get("csi.target_pct"), "80.0");
    assert.equal(settingsMap.get("mail.driver"), "log");
    assert.equal(settingsMap.get("system.timezone"), SYSTEM_TIMEZONE);
    assert.equal(settingsMap.get("system.smap_url"), SMAP_ISO_37001_URL);
    assert.equal(settingsMap.get("complaint.sla_hours"), String(COMPLAINT_SLA_HOURS));

    const projectCodes = new Set(DEMO_PROJECTS.map((p) => p.code));
    assert.equal(projectCodes.size, DEMO_PROJECTS.length);

    const personnelEmails = new Set(DEMO_PERSONNEL.map((p) => p.email));
    const personnelCodes = new Set(DEMO_PERSONNEL.map((p) => p.employeeCode));
    assert.equal(personnelEmails.size, DEMO_PERSONNEL.length);
    assert.equal(personnelCodes.size, DEMO_PERSONNEL.length);
  });
});
