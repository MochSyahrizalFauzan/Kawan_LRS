import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, describe, it } from "node:test";
import { createApp } from "../../app.js";
import { hashPassword } from "../../core/auth-security/index.js";
import { normalizePdfText } from "../../core/excel-report/index.js";
import { prisma } from "../../core/prisma.js";
import { disconnectRedis } from "../../core/redis.js";
import { AnalyticsService } from "./analytics.service.js";

function extractCookieHeader(setCookieHeaders: string[]): string {
  return setCookieHeaders
    .map((item) => item.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

describe("MOD-02 (analytics) — CSI Parity, Dashboard & Export (.xlsx/.csv/.pdf) Integration", () => {
  const createdSurveyIds: string[] = [];
  const createdProjectIds: string[] = [];
  const createdUserIds: string[] = [];

  after(async () => {
    try {
      if (createdSurveyIds.length > 0) {
        await prisma.surveyResponse.deleteMany({ where: { id: { in: createdSurveyIds } } });
      }
      if (createdProjectIds.length > 0) {
        await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
      }
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      await prisma.auditLog.deleteMany({
        where: { module: "EXPORT", action: "ANALYTICS_EXPORT", targetRef: { startsWith: "KAWAN-LRS-" } },
      });
    } finally {
      await disconnectRedis();
      await prisma.$disconnect();
    }
  });

  it("exposes CSR service metadata and normalizes WinAnsi PDF symbols cleanly", () => {
    const service = new AnalyticsService();
    const meta = service.getModuleMetadata();
    assert.equal(meta.moduleCode, "MOD-02");
    assert.equal(meta.status, "active");

    assert.equal(normalizePdfText("I×S – GAP ≥ 0 ≤ 5 “Test”"), 'IxS - GAP >= 0 <= 5 "Test"');
  });

  it("verifies cross-year CSI parity, monthly trend, 404 EMPTY_EXPORT_DATA, and .xlsx/.csv/.pdf exports", async () => {
    const app = createApp({
      authRouterOptions: {
        loginRateLimit: { maxRequests: 100, windowMs: 60_000, redisClient: null },
      },
    });
    const server = app.listen(0);
    const runSuffix = Date.now().toString(36).slice(-5).toUpperCase();

    try {
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;

      const viewerRole = await prisma.role.findUniqueOrThrow({ where: { code: "VIEWER_MANAJEMEN" } });
      const viewerEmail = `viewer.m2.${runSuffix.toLowerCase()}@lrs.co.id`;
      const pass = "ViewerM2!2026";
      const viewerUser = await prisma.user.create({
        data: {
          username: `viewer_m2_${runSuffix.toLowerCase()}`,
          email: viewerEmail,
          fullName: "Viewer Manajemen Uji MOD-02",
          passwordHash: hashPassword(pass),
          roleId: viewerRole.id,
          isActive: true,
        },
      });
      createdUserIds.push(viewerUser.id);

      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: viewerEmail, password: pass }),
      });
      assert.equal(loginRes.status, 200);
      const viewerCookie = extractCookieHeader(loginRes.headers.getSetCookie());

      // Seed proyek uji + 2 survei lintas tahun (Des 2025 Kat A & Jan 2026 Kat B) dengan payload uji Formula Injection
      const project = await prisma.project.create({
        data: {
          code: `TST-M2-PRJ-${runSuffix}`,
          name: `Proyek Analitik CSI ${runSuffix}`,
          clientName: "PT MRT Jakarta",
          targetRespondentCount: 4,
          status: "ACTIVE",
        },
      });
      createdProjectIds.push(project.id);

      const s1 = await prisma.surveyResponse.create({
        data: {
          referenceNo: `SRV-M2-1-${runSuffix}`,
          source: "PUBLIC_GENERAL",
          category: "A",
          language: "id",
          projectId: project.id,
          projectCodeSnapshot: project.code,
          projectNameSnapshot: project.name,
          clientName: "=CMD|' /C calc'!A0", // Uji anti Formula Injection saat export CSV!
          hasLowScore: false,
          submittedAt: new Date("2025-12-20T05:00:00.000Z"),
          periodYear: 2025,
          periodMonth: 12,
          answers: {
            create: [
              { category: "A", indicatorCode: "A1", importanceScore: 5, satisfactionScore: 4 }, // I=100, S=80
              { category: "A", indicatorCode: "A2", importanceScore: 4, satisfactionScore: 5 }, // I=80, S=100
            ],
          },
        },
      });
      const s2 = await prisma.surveyResponse.create({
        data: {
          referenceNo: `SRV-M2-2-${runSuffix}`,
          source: "PUBLIC_GENERAL",
          category: "B",
          language: "id",
          projectId: project.id,
          projectCodeSnapshot: project.code,
          projectNameSnapshot: project.name,
          clientName: "Responden Jan 2026",
          hasLowScore: false,
          submittedAt: new Date("2026-01-10T05:00:00.000Z"),
          periodYear: 2026,
          periodMonth: 1,
          answers: {
            create: [
              { category: "B", indicatorCode: "B1", importanceScore: 5, satisfactionScore: 5 }, // I=100, S=100
            ],
          },
        },
      });
      createdSurveyIds.push(s1.id, s2.id);

      // 1. Uji dashboard lintas tahun (Des 2025 - Jan 2026):
      // A1: I=100, S=80 -> IxS=8000; A2: I=80, S=100 -> IxS=8000; B1: I=100, S=100 -> IxS=10000
      // Sum I = 280, Sum IxS = 26000 -> CSI Total = 26000 / 280 = 92.8571... -> 92.86% (Sangat Puas)
      const dashRes = await fetch(
        `${baseUrl}/api/analytics/dashboard?projectId=${project.id}&fromYear=2025&fromMonth=12&toYear=2026&toMonth=1`,
        { headers: { Cookie: viewerCookie } },
      );
      assert.equal(dashRes.status, 200);
      const dash = (await dashRes.json()) as {
        kpi: { totalRespondents: number; csiTotalPct: number; predicate: { code: string } };
        monthlyTrend: Array<{ year: number; month: number; respondentCount: number }>;
      };
      assert.equal(dash.kpi.totalRespondents, 2);
      assert.equal(dash.kpi.csiTotalPct, 92.86);
      assert.equal(dash.kpi.predicate.code, "SANGAT_PUAS");
      assert.equal(dash.monthlyTrend.length, 2);
      assert.equal(dash.monthlyTrend[0]?.year, 2025);
      assert.equal(dash.monthlyTrend[0]?.month, 12);
      assert.equal(dash.monthlyTrend[1]?.year, 2026);
      assert.equal(dash.monthlyTrend[1]?.month, 1);

      // 2. Uji Matriks CSI endpoint
      const matrixRes = await fetch(
        `${baseUrl}/api/analytics/csi-matrix?projectId=${project.id}&fromYear=2025&fromMonth=12&toYear=2026&toMonth=1`,
        { headers: { Cookie: viewerCookie } },
      );
      assert.equal(matrixRes.status, 200);
      const matrixBody = (await matrixRes.json()) as { matrix: { rows: unknown[] } };
      assert.equal(matrixBody.matrix.rows.length, 21);

      // 3. Uji aturan data kosong -> 404 EMPTY_EXPORT_DATA
      const emptyExportRes = await fetch(
        `${baseUrl}/api/analytics/export?format=xlsx&scope=summary&projectId=${project.id}&fromYear=2020&fromMonth=1&toYear=2020&toMonth=12`,
        { headers: { Cookie: viewerCookie } },
      );
      assert.equal(emptyExportRes.status, 404);
      const emptyBody = (await emptyExportRes.json()) as { error: string };
      assert.equal(emptyBody.error, "EMPTY_EXPORT_DATA");

      // 4. Ekspor XLSX (zip magic bytes PK)
      const xlsxRes = await fetch(
        `${baseUrl}/api/analytics/export?format=xlsx&scope=summary&projectId=${project.id}&fromYear=2025&fromMonth=12&toYear=2026&toMonth=1`,
        { headers: { Cookie: viewerCookie } },
      );
      assert.equal(xlsxRes.status, 200);
      const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
      assert.equal(xlsxBuf[0], 0x50); // 'P'
      assert.equal(xlsxBuf[1], 0x4b); // 'K'

      // 5. Ekspor CSV survei -> pastikan formula `=CMD` di-escape dengan petik tunggal (`'=CMD`)
      const csvRes = await fetch(
        `${baseUrl}/api/analytics/export?format=csv&scope=surveys&projectId=${project.id}&fromYear=2025&fromMonth=12&toYear=2026&toMonth=1`,
        { headers: { Cookie: viewerCookie } },
      );
      assert.equal(csvRes.status, 200);
      const csvText = await csvRes.text();
      assert.ok(csvText.includes("'=CMD"), "CSV export MUST sanitize formula injection prefixes");

      // 6. Ekspor PDF -> pastikan header `%PDF-1.4` valid & terkompilasi rapi
      const pdfRes = await fetch(
        `${baseUrl}/api/analytics/export?format=pdf&scope=summary&projectId=${project.id}&fromYear=2025&fromMonth=12&toYear=2026&toMonth=1`,
        { headers: { Cookie: viewerCookie } },
      );
      assert.equal(pdfRes.status, 200);
      assert.equal(pdfRes.headers.get("content-type"), "application/pdf");
      const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
      assert.equal(pdfBuf.subarray(0, 8).toString("latin1"), "%PDF-1.4");
      assert.ok(pdfBuf.toString("latin1").includes("%%EOF"));
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
