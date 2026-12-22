import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { migrateLegacyJsonData } from "../../prisma/migrate-legacy-json.js";
import { prisma } from "../core/prisma.js";

describe("Fase 3 — Legacy JSON Idempotent Migration Script", () => {
  const tempDirs: string[] = [];
  const createdProjectCodes: string[] = [];
  const createdPersonnelCodes: string[] = [];
  const createdQrShortCodes: string[] = [];
  const createdRecipientEmails: string[] = [];

  after(async () => {
    if (createdQrShortCodes.length > 0) {
      await prisma.qrLink.deleteMany({ where: { shortCode: { in: createdQrShortCodes } } });
    }
    if (createdProjectCodes.length > 0) {
      await prisma.project.deleteMany({ where: { code: { in: createdProjectCodes } } });
    }
    if (createdPersonnelCodes.length > 0) {
      await prisma.personnel.deleteMany({ where: { employeeCode: { in: createdPersonnelCodes } } });
    }
    if (createdRecipientEmails.length > 0) {
      await prisma.notificationRecipient.deleteMany({
        where: { email: { in: createdRecipientEmails } },
      });
    }
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("skips gracefully when legacy directory does not exist", async () => {
    const res = await migrateLegacyJsonData({
      sourceDir: path.join(os.tmpdir(), `kawan-missing-legacy-${Date.now()}`),
      prismaClient: prisma,
    });
    assert.equal(res.skippedMissingDir, true);
    assert.equal(res.qrLinksUpserted, 0);
    assert.equal(res.recipientsUpserted, 0);
  });

  it("migrates legacy JSON files idempotently across 2 consecutive runs without duplicates", async () => {
    const tag = Date.now().toString(36);
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "kawan-legacy-mig-"));
    tempDirs.push(tmpDir);

    mkdirSync(path.join(tmpDir, "kawan"), { recursive: true });
    mkdirSync(path.join(tmpDir, "qr-link-registry"), { recursive: true });

    const projCode = `CTR-LEG-${tag.toUpperCase()}`;
    const empCode = `EMP-LEG-${tag.toUpperCase()}`;
    const qrShort = `leg${tag.slice(-5)}`;
    const recipEmail = `legacy.mig.${tag}@lrs.co.id`;

    createdProjectCodes.push(projCode);
    createdPersonnelCodes.push(empCode);
    createdQrShortCodes.push(qrShort);
    createdRecipientEmails.push(recipEmail);

    writeFileSync(
      path.join(tmpDir, "kawan/projects.json"),
      JSON.stringify([
        {
          code: projCode,
          name: `Proyek Legacy Uji ${tag}`,
          client_name: "PT KAI Legacy",
          contract_number: projCode,
          target_respondent_count: 10,
          status: "ACTIVE",
        },
      ]),
    );

    writeFileSync(
      path.join(tmpDir, "kawan/personnel.json"),
      JSON.stringify([
        {
          employee_code: empCode,
          name: `Personel Legacy ${tag}`,
          division: "Divisi Persinyalan",
          whatsapp: "081299990000",
          email: `pic.leg.${tag}@lrs.co.id`,
          is_active: true,
        },
      ]),
    );

    writeFileSync(
      path.join(tmpDir, "qr-link-registry/records.json"),
      JSON.stringify({
        [qrShort]: {
          short_code: qrShort,
          qr_id: `QR-LEG-${tag.toUpperCase()}`,
          title: `QR Proyek Legacy ${tag}`,
          project_name: `Proyek Legacy Uji ${tag}`,
          project_code: projCode,
          personnel_name: `Personel Legacy ${tag}`,
          category_id: "B",
          mode: "project",
          expiry_preset: "7d",
          expires_at: "2027-12-31T16:59:00.000Z",
          is_revoked: false,
          open_count: 4,
          submit_count: 2,
        },
      }),
    );

    writeFileSync(
      path.join(tmpDir, "kawan/notification_recipients.json"),
      JSON.stringify({
        recipients: [
          {
            name: "GRCMS Legacy Uji",
            email: recipEmail,
            is_active: true,
            notify_survey: true,
            notify_low_score: true,
            notify_complaint: true,
            notes: "Migrasi uji",
          },
        ],
      }),
    );

    // Dry-run tidak menulis ke DB
    const dryRes = await migrateLegacyJsonData({
      sourceDir: tmpDir,
      dryRun: true,
      prismaClient: prisma,
    });
    assert.equal(dryRes.dryRun, true);
    assert.equal(dryRes.projectsUpserted, 1);
    assert.equal(dryRes.qrLinksUpserted, 1);
    assert.equal(dryRes.recipientsUpserted, 1);
    const beforeRun = await prisma.qrLink.findUnique({ where: { shortCode: qrShort } });
    assert.equal(beforeRun, null);

    // Run 1 + Run 2 (idempoten)
    const run1 = await migrateLegacyJsonData({ sourceDir: tmpDir, prismaClient: prisma });
    const run2 = await migrateLegacyJsonData({ sourceDir: tmpDir, prismaClient: prisma });

    assert.equal(run1.projectsUpserted, 1);
    assert.equal(run1.qrLinksUpserted, 1);
    assert.equal(run1.recipientsUpserted, 1);
    assert.equal(run2.qrLinksUpserted, 1);

    const qrCount = await prisma.qrLink.count({ where: { shortCode: qrShort } });
    const projCount = await prisma.project.count({ where: { code: projCode } });
    const recipCount = await prisma.notificationRecipient.count({ where: { email: recipEmail } });
    assert.equal(qrCount, 1);
    assert.equal(projCount, 1);
    assert.equal(recipCount, 1);
  });
});
