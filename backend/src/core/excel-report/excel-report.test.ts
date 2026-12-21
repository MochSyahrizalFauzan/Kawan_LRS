import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";
import { ImportBatchStatus, SurveySource } from "@prisma/client";
import ExcelJS from "exceljs";
import { calculateCsiSummary } from "../csi-engine/index.js";
import { checkDatabaseConnection, disconnectPrisma, prisma } from "../prisma.js";
import { disconnectRedis } from "../redis.js";
import {
  SpreadsheetParseError,
  commitImportBatch,
  exportAuditLogsToCsv,
  exportAuditLogsToXlsx,
  exportCombinedReportXlsx,
  exportComplaintsToCsv,
  exportCsiMatrixToCsv,
  exportCsiMatrixToXlsx,
  exportSurveysToCsv,
  exportSurveysToXlsx,
  generateComplaintTemplateBuffer,
  generateSurveyTemplateBuffer,
  parseComplaintSpreadsheet,
  parseSurveySpreadsheet,
  rollbackImportBatch,
  sanitizeSpreadsheetCell,
} from "./index.js";

describe("CORE-03 — Formula Injection Sanitization, Templates & Exporters", () => {
  it("escapes dangerous formula prefixes in CSV and ExcelJS exports", async () => {
    const payloads = ["=CMD|' /C calc'!A0", "+1+1", "-2+3", "@SUM(1,2)", "\t=1", "\r=2"];
    for (const p of payloads) {
      assert.equal(sanitizeSpreadsheetCell(p), `'${p}`);
    }

    const csv = exportSurveysToCsv([
      {
        referenceNo: "SRV-TEST-001",
        submittedAt: "2026-03-10T03:00:00.000Z",
        projectCodeSnapshot: "CTR-001",
        projectNameSnapshot: "=HYPERLINK(\"http://evil\")",
        category: "A",
        clientName: "+Admin",
        generalNotes: "@SUM(A1:A5)",
        hasLowScore: true,
        answers: [{ indicatorCode: "A1", importanceScore: 5, satisfactionScore: 3, lowScoreReason: "-1*cmd" }],
      },
    ]);
    assert.ok(csv.includes("'=HYPERLINK"));
    assert.ok(csv.includes("'+Admin"));
    assert.ok(csv.includes("'@SUM(A1:A5)"));
    assert.ok(csv.includes("A1: -1*cmd"));

    const xlsxBuf = await exportSurveysToXlsx([
      {
        referenceNo: "SRV-TEST-001",
        submittedAt: "2026-03-10T03:00:00.000Z",
        projectCodeSnapshot: "CTR-001",
        projectNameSnapshot: "=CMD|' /C calc'!A0",
        category: "A",
        clientName: "-Danger",
        hasLowScore: false,
        answers: [{ indicatorCode: "A1", importanceScore: 5, satisfactionScore: 5 }],
      },
    ]);
    const wb = new ExcelJS.Workbook();
    // @ts-expect-error Buffer generic alignment with ExcelJS typings
    await wb.xlsx.load(xlsxBuf);
    const sheet = wb.getWorksheet("Data Survei");
    assert.ok(sheet);
    assert.equal(sheet.getRow(2).getCell(5).value, "'=CMD|' /C calc'!A0");
    assert.equal(sheet.getRow(2).getCell(7).value, "'-Danger");

    const complaintCsv = exportComplaintsToCsv([
      {
        ticketNo: "TKT-001",
        submittedAt: "2026-03-10T03:00:00.000Z",
        projectNameSnapshot: "Proyek A",
        reporterName: "@Reporter",
        complaintType: "TEKNIS",
        urgency: "TINGGI",
        description: "=1+1",
        status: "OPEN",
        slaDueAt: "2026-03-12T03:00:00.000Z",
      },
    ]);
    assert.ok(complaintCsv.includes("'@Reporter"));
    assert.ok(complaintCsv.includes("'=1+1"));
  });

  it("generates clean survey & complaint .xlsx templates and supports round-trip parsing", async () => {
    const surveyTpl = await generateSurveyTemplateBuffer();
    const surveyPreview = await parseSurveySpreadsheet(surveyTpl, { fileName: "Template_Survei.xlsx" });
    assert.equal(surveyPreview.detection.format, "template");
    assert.equal(surveyPreview.errors.length, 0);
    assert.equal(surveyPreview.validRecords.length, 3);
    assert.deepEqual(surveyPreview.breakdown, { A: 1, B: 1, C: 1 });

    const complaintTpl = await generateComplaintTemplateBuffer();
    const complaintPreview = await parseComplaintSpreadsheet(complaintTpl, { fileName: "Template_Keluhan.xlsx" });
    assert.equal(complaintPreview.detection.format, "template");
    assert.equal(complaintPreview.errors.length, 0);
    assert.equal(complaintPreview.validRecords.length, 3);
    assert.deepEqual(complaintPreview.breakdown, { OPEN: 1, IN_PROGRESS: 1, RESOLVED: 1 });
  });

  it("exports CSI Matrix, Audit Trail, and Combined 3-sheet workbook cleanly", async () => {
    const csiSummary = calculateCsiSummary([
      {
        id: "s1",
        projectId: "p1",
        projectCode: "CTR-01",
        projectName: "Persinyalan",
        category: "A",
        periodYear: 2026,
        periodMonth: 3,
        answers: [{ indicatorCode: "A1", importanceScore: 5, satisfactionScore: 4 }],
      },
    ]);

    const csiCsv = exportCsiMatrixToCsv(csiSummary);
    assert.ok(csiCsv.includes("A1"));
    const csiXlsx = await exportCsiMatrixToXlsx(csiSummary);
    assert.ok(csiXlsx.length > 500);

    const auditCsv = exportAuditLogsToCsv([
      {
        id: "aud-1",
        createdAt: "2026-03-10T03:00:00.000Z",
        actorName: "Super Admin",
        module: "SURVEY",
        action: "IMPORT_SURVEY_APPEND",
        reason: "=injected",
      },
    ]);
    assert.ok(auditCsv.includes("'=injected"));
    const auditXlsx = await exportAuditLogsToXlsx([
      {
        id: "aud-1",
        createdAt: "2026-03-10T03:00:00.000Z",
        actorName: "Super Admin",
        module: "SURVEY",
        action: "IMPORT_SURVEY_APPEND",
      },
    ]);
    assert.ok(auditXlsx.length > 500);

    const combined = await exportCombinedReportXlsx({
      csiSummary,
      surveys: [],
      complaints: [],
    });
    const wb = new ExcelJS.Workbook();
    // @ts-expect-error Buffer generic alignment with ExcelJS typings
    await wb.xlsx.load(combined);
    assert.deepEqual(
      wb.worksheets.map((w) => w.name),
      ["Ringkasan & CSI", "Data Survei", "Data Keluhan"],
    );
  });
});

describe("CORE-03 — Smart Importer (CSV, Legacy Multi-Sheet, .xls Rejection)", () => {
  it("rejects legacy binary .xls (OLE2 D0 CF 11 E0) with a clear guidance error", async () => {
    const fakeLegacyXls = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await assert.rejects(
      () => parseSurveySpreadsheet(fakeLegacyXls, { fileName: "rekap_lama.xls" }),
      (err: unknown) => err instanceof SpreadsheetParseError && err.code === "UNSUPPORTED_LEGACY_XLS",
    );
  });

  it("parses CSV and legacy multi-sheet PT LRS workbooks with D->B, C6->C5, auto-split, clamping, and deduplication", async () => {
    // 1. Uji CSV dengan delimiter titik-koma + auto-deteksi kategori
    const csvContent = [
      "Tanggal Survei;Nama Responden;Proyek;Kpt A1;Kps A1;Kpt A2;Kps A2",
      "2026-03-10;Rina Sari;Proyek Persinyalan;5;5;4;3",
      "2026-03-10;Rina Sari;Proyek Persinyalan;5;5;4;3", // duplikat dalam file
    ].join("\r\n");

    const csvPreview = await parseSurveySpreadsheet(Buffer.from(csvContent, "utf8"), { fileName: "survei.csv" });
    assert.equal(csvPreview.validRecords.length, 1);
    assert.equal(csvPreview.skippedDuplicates.length, 1);
    assert.equal(csvPreview.validRecords[0].category, "A");
    assert.equal(csvPreview.validRecords[0].hasLowScore, true);

    // 2. Uji workbook multi-sheet historis PT LRS ("All" + "Resume" diabaikan, header di baris 4, D1->B8, C6->C5, auto-split B+C, clamp 7->5)
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Resume").addRow(["Ringkasan diabaikan"]);
    const wsAll = wb.addWorksheet("All");
    wsAll.addRow(["REKAPITULASI HISTORIS PT LRS"]);
    wsAll.addRow(["Tabulasi Ringkas"]);
    wsAll.addRow([]);
    wsAll.addRow([
      "Tanggal",
      "Nama",
      "Proyek",
      "Kpt D1",
      "Kps D1",
      "Kpt C5",
      "Kps C5",
      "Kpt C6",
      "Kps C6",
    ]);
    // 1 baris berisi D1 (menjadi B8 -> Kategori B) DAN C6 (menjadi C5 -> Kategori C) dengan skor Kpt D1 = 7 (di-clamp ke 5)
    wsAll.addRow(["15/02/2025", "", "Proyek Multi Kategori", 7, 4, 2, 2, 5, 3]);

    const legacyBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const legacyPreview = await parseSurveySpreadsheet(legacyBuf, { fileName: "rekap_historis_lrs.xlsx" });

    assert.equal(legacyPreview.detection.format, "legacy_lrs");
    assert.equal(legacyPreview.detection.primarySheet, "All");
    assert.equal(legacyPreview.splitRowCount, 1);
    assert.equal(legacyPreview.validRecords.length, 2);
    assert.deepEqual(legacyPreview.breakdown, { A: 0, B: 1, C: 1 });

    const recB = legacyPreview.validRecords.find((r) => r.category === "B");
    const recC = legacyPreview.validRecords.find((r) => r.category === "C");
    assert.ok(recB && recC);
    assert.equal(recB.clientName, "NN (Anonim)");
    assert.equal(recB.answers[0].indicatorCode, "B8");
    assert.equal(recB.answers[0].importanceScore, 5); // clamped from 7 -> 5
    assert.equal(recC.answers[0].indicatorCode, "C5"); // mapped from C6 -> C5 (old C5 skipped)
    assert.equal(recC.answers[0].satisfactionScore, 3);
    assert.ok(recC.answers[0].lowScoreReason?.includes("Data impor historis"));

    const adjustmentCodes = new Set(legacyPreview.autoAdjustments.map((a) => a.code));
    assert.ok(adjustmentCodes.has("header_row_detected"));
    assert.ok(adjustmentCodes.has("legacy_d_to_b"));
    assert.ok(adjustmentCodes.has("legacy_c6_to_c5"));
    assert.ok(adjustmentCodes.has("multi_category_split"));
    assert.ok(adjustmentCodes.has("score_clamped"));
    assert.ok(adjustmentCodes.has("anonymous_respondent"));
  });
});

describe("CORE-03 — Live MySQL Commit, REPLACE Protection & Isolated Rollback + Audit Trail", () => {
  after(async () => {
    await disconnectRedis();
    await disconnectPrisma();
  });

  it("commits and rolls back Survey vs Complaint batches in full isolation while protecting organic records", async (t) => {
    try {
      await checkDatabaseConnection(prisma);
    } catch {
      t.skip("MySQL tidak aktif; melewati integration test CORE-03.");
      return;
    }

    const runId = randomUUID().slice(0, 8);
    const createdBatchIds: string[] = [];
    const createdAuditIds: string[] = [];
    let organicSurveyId: string | null = null;

    try {
      // 1. Buat 1 survei organik publik yang HARUS kebal terhadap mode REPLACE & rollback batch
      const organicSurvey = await prisma.surveyResponse.create({
        data: {
          referenceNo: `SRV-ORG-${runId}`,
          source: SurveySource.PUBLIC_GENERAL,
          category: "A",
          projectNameSnapshot: "Survei Umum (Non-Kontrak)",
          clientName: `Organik Client ${runId}`,
          hasLowScore: false,
          periodYear: 2026,
          periodMonth: 3,
          answers: {
            create: [{ category: "A", indicatorCode: "A1", importanceScore: 5, satisfactionScore: 5 }],
          },
        },
      });
      organicSurveyId = organicSurvey.id;

      // 2. Commit batch SURVEI #1 (APPEND) dan batch KELUHAN #1 (APPEND)
      const surveyTpl = await generateSurveyTemplateBuffer();
      const surveyPreview = await parseSurveySpreadsheet(surveyTpl, { fileName: `srv_${runId}.xlsx` });
      const complaintTpl = await generateComplaintTemplateBuffer();
      const complaintPreview = await parseComplaintSpreadsheet(complaintTpl, { fileName: `klh_${runId}.xlsx` });

      const actor = { name: "Admin SisMan Uji", email: "sisman@lrs.co.id" };

      const srvCommit1 = await commitImportBatch({
        type: "SURVEY",
        mode: "APPEND",
        fileName: `srv_${runId}.xlsx`,
        preview: surveyPreview,
        actor,
      });
      createdBatchIds.push(srvCommit1.batchId);
      createdAuditIds.push(srvCommit1.auditLogId);
      assert.ok(srvCommit1.batchCode.startsWith("IMP-SRV-"));
      assert.equal(srvCommit1.importedCount, 3);

      const klhCommit1 = await commitImportBatch({
        type: "COMPLAINT",
        mode: "APPEND",
        fileName: `klh_${runId}.xlsx`,
        preview: complaintPreview,
        actor,
      });
      createdBatchIds.push(klhCommit1.batchId);
      createdAuditIds.push(klhCommit1.auditLogId);
      assert.ok(klhCommit1.batchCode.startsWith("IMP-KLH-"));
      assert.equal(klhCommit1.importedCount, 3);

      // 3. Commit batch SURVEI #2 (REPLACE): harus mengganti batch impor survei #1,
      //    menandai batch #1 ROLLED_BACK ("Replaced by ..."), TETAPI melindungi survei organik & keluhan!
      const srvCommit2 = await commitImportBatch({
        type: "SURVEY",
        mode: "REPLACE",
        fileName: `srv_replace_${runId}.xlsx`,
        preview: surveyPreview,
        actor,
      });
      createdBatchIds.push(srvCommit2.batchId);
      createdAuditIds.push(srvCommit2.auditLogId);

      const oldBatch = await prisma.importBatch.findUniqueOrThrow({ where: { id: srvCommit1.batchId } });
      assert.equal(oldBatch.status, ImportBatchStatus.ROLLED_BACK);
      assert.equal(oldBatch.rollbackReason, `Replaced by ${srvCommit2.batchCode}`);

      const stillOrganic = await prisma.surveyResponse.findUnique({ where: { id: organicSurveyId } });
      assert.ok(stillOrganic, "Survei organik publik WAJIB tetap ada setelah mode REPLACE");

      const klhCountBeforeRollback = await prisma.complaint.count({ where: { importBatchId: klhCommit1.batchId } });
      assert.equal(klhCountBeforeRollback, 3, "Data keluhan tidak boleh terpengaruh oleh REPLACE survei");

      // 4. Rollback batch SURVEI #2 -> hanya menghapus survey_responses batch #2; keluhan tetap utuh!
      const srvRollback = await rollbackImportBatch({
        batchId: srvCommit2.batchId,
        actor,
        reason: "Uji isolasi rollback survei",
      });
      createdAuditIds.push(srvRollback.auditLogId);
      assert.equal(srvRollback.deletedRecordCount, 3);

      const srvRemaining = await prisma.surveyResponse.count({ where: { importBatchId: srvCommit2.batchId } });
      assert.equal(srvRemaining, 0);
      const klhStillIntact = await prisma.complaint.count({ where: { importBatchId: klhCommit1.batchId } });
      assert.equal(klhStillIntact, 3, "Rollback IMP-SRV-* TIDAK BOLEH menghapus tabel complaints");

      // 5. Rollback batch KELUHAN #1 -> hanya menghapus complaints batch #1; survei organik tetap utuh!
      const klhRollback = await rollbackImportBatch({
        batchId: klhCommit1.batchId,
        actor,
        reason: "Uji isolasi rollback keluhan",
      });
      createdAuditIds.push(klhRollback.auditLogId);
      assert.equal(klhRollback.deletedRecordCount, 3);

      const klhRemaining = await prisma.complaint.count({ where: { importBatchId: klhCommit1.batchId } });
      assert.equal(klhRemaining, 0);
      const organicStillIntact = await prisma.surveyResponse.findUnique({ where: { id: organicSurveyId } });
      assert.ok(organicStillIntact, "Rollback IMP-KLH-* TIDAK BOLEH menghapus tabel survey_responses");

      // Verifikasi seluruh Audit Trail tercatat
      const auditCount = await prisma.auditLog.count({ where: { id: { in: createdAuditIds } } });
      assert.equal(auditCount, createdAuditIds.length);
    } finally {
      if (organicSurveyId) {
        await prisma.surveyResponse.deleteMany({ where: { id: organicSurveyId } });
      }
      if (createdBatchIds.length > 0) {
        await prisma.surveyResponse.deleteMany({ where: { importBatchId: { in: createdBatchIds } } });
        await prisma.complaint.deleteMany({ where: { importBatchId: { in: createdBatchIds } } });
        await prisma.importBatch.deleteMany({ where: { id: { in: createdBatchIds } } });
      }
      if (createdAuditIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { id: { in: createdAuditIds } } });
      }
    }
  });
});
