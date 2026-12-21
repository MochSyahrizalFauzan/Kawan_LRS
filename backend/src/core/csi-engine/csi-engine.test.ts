import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, it } from "node:test";
import type { PrismaClient } from "@prisma/client";
import { createRedisClient, disconnectRedis, ensureRedisConnected, getRedisClient } from "../redis.js";
import {
  buildCsiCacheKey,
  buildSurveyCsiWhereClause,
  calculateCsiMatrix,
  calculateCsiSummary,
  getCsiAnalytics,
  getCsiQualityPredicate,
  invalidateCsiCache,
  toWibPeriod,
  type CsiSurveyInput,
} from "./index.js";

const SAMPLE_SURVEYS: readonly CsiSurveyInput[] = [
  // Proyek 1 — Nov 2025 WIB, Kategori A (campuran skor < 4)
  {
    id: "srv-1",
    projectId: "proj-1",
    projectCode: "CTR-LRS-2026-001",
    projectName: "Sistem Persinyalan Manggarai - Bekasi",
    category: "A",
    periodYear: 2025,
    periodMonth: 11,
    answers: [
      { indicatorCode: "A1", importanceScore: 5, satisfactionScore: 5 },
      { indicatorCode: "A2", importanceScore: 5, satisfactionScore: 4 },
      { indicatorCode: "A3", importanceScore: 4, satisfactionScore: 3, lowScoreReason: "Perlu klarifikasi kebutuhan lebih awal" },
      { indicatorCode: "A4", importanceScore: 4, satisfactionScore: 4 },
      { indicatorCode: "A5", importanceScore: 5, satisfactionScore: 5 },
    ],
  },
  // Proyek 1 — Jan 2026 WIB (tepat 2025-12-31T18:30:00Z = 2026-01-01T01:30:00+07:00 WIB!), Kategori A
  {
    id: "srv-2",
    projectId: "proj-1",
    projectCode: "CTR-LRS-2026-001",
    projectName: "Sistem Persinyalan Manggarai - Bekasi",
    category: "A",
    submittedAt: "2025-12-31T18:30:00.000Z",
    answers: [
      { indicatorCode: "A1", importanceScore: 5, satisfactionScore: 4 },
      { indicatorCode: "A2", importanceScore: 4, satisfactionScore: 3, lowScoreReason: "Respon komunikasi kurang cepat" },
      { indicatorCode: "A3", importanceScore: 5, satisfactionScore: 5 },
      { indicatorCode: "A4", importanceScore: 5, satisfactionScore: 4 },
      { indicatorCode: "A5", importanceScore: 4, satisfactionScore: 4 },
    ],
  },
  // Proyek 2 — Feb 2026 WIB, Kategori B (termasuk skor rendah < 4)
  {
    id: "srv-3",
    projectId: "proj-2",
    projectCode: "CTR-LRS-2026-014",
    projectName: "Upgrade Telekomunikasi KRL",
    category: "B",
    periodYear: 2026,
    periodMonth: 2,
    answers: [
      { indicatorCode: "B1", importanceScore: 5, satisfactionScore: 2, lowScoreReason: "Keterlambatan jadwal instalasi" },
      { indicatorCode: "B2", importanceScore: 4, satisfactionScore: 4 },
      { indicatorCode: "B3", importanceScore: 5, satisfactionScore: 5 },
    ],
  },
  // General (Non-Kontrak) — Mar 2026 WIB, Kategori C
  {
    id: "srv-4",
    projectId: null,
    projectCode: "GENERAL",
    projectName: "Survei Umum (Non-Kontrak)",
    category: "C",
    periodYear: 2026,
    periodMonth: 3,
    answers: [
      { indicatorCode: "C1", importanceScore: 4, satisfactionScore: 5 },
      { indicatorCode: "C2", importanceScore: 5, satisfactionScore: 5 },
    ],
  },
];

describe("CORE-02 — CSI Calculation Engine (100% Legacy Formula Parity)", () => {
  it("computes exact legacy distributions, I, S, GAP, IxS, category CSI, and total CSI", () => {
    // Hitung khusus Kategori A (srv-1 & srv-2) dan verifikasi manual angka eksak
    const matrixA = calculateCsiMatrix(SAMPLE_SURVEYS, { category: "A" });

    assert.equal(matrixA.respondentCount, 2);
    assert.equal(matrixA.hasData, true);
    assert.equal(matrixA.ratedIndicatorCount, 5);
    assert.equal(matrixA.lowScoreResponseCount, 2);
    assert.equal(matrixA.lowScoreAnswerCount, 2);

    // Indikator A1: imp=[5,5] -> I=100; sat=[5,4] -> p4=50%, p5=50% -> weighted=450 -> S=90
    const rowA1 = matrixA.rows.find((r) => r.code === "A1");
    assert.ok(rowA1);
    assert.equal(rowA1.impDist[5], 100);
    assert.equal(rowA1.satDist[4], 50);
    assert.equal(rowA1.satDist[5], 50);
    assert.equal(rowA1.indexI, 100);
    assert.equal(rowA1.indexS, 90);
    assert.equal(rowA1.gap, -10);
    assert.equal(rowA1.impSatisf, 9000);

    // Indikator A2: imp=[5,4] -> I=90; sat=[4,3] -> S=70; GAP=-20; IxS=6300
    const rowA2 = matrixA.rows.find((r) => r.code === "A2");
    assert.ok(rowA2);
    assert.equal(rowA2.indexI, 90);
    assert.equal(rowA2.indexS, 70);
    assert.equal(rowA2.gap, -20);
    assert.equal(rowA2.impSatisf, 6300);
    assert.equal(rowA2.lowScoreCount, 1);

    // Indikator A3: imp=[4,5] -> I=90; sat=[3,5] -> S=80; GAP=-10; IxS=7200
    // Indikator A4: imp=[4,5] -> I=90; sat=[4,4] -> S=80; GAP=-10; IxS=7200
    // Indikator A5: imp=[5,4] -> I=90; sat=[5,4] -> S=90; GAP=0;   IxS=8100
    // Total: sumI = 100+90+90+90+90 = 460
    //        sumIxS = 9000+6300+7200+7200+8100 = 37800
    //        csiA = 37800 / 460 = 82.17391304347827%
    assert.equal(matrixA.totalSumI, 460);
    assert.equal(matrixA.totalSumIxS, 37800);
    assert.ok(Math.abs(matrixA.csiTotal - 37800 / 460) < 1e-9);
    assert.equal(matrixA.byCategory.A?.csiPct, matrixA.csiTotal);
    assert.equal(matrixA.predicate.code, "SANGAT_PUAS");
    assert.equal(matrixA.worstGapRow?.code, "A2");
  });

  it("handles empty datasets cleanly without NaN or Infinity", () => {
    const empty = calculateCsiSummary([]);
    assert.equal(empty.matrix.hasData, false);
    assert.equal(empty.matrix.respondentCount, 0);
    assert.equal(empty.matrix.csiTotal, 0);
    assert.equal(empty.matrix.avgI, 0);
    assert.equal(empty.matrix.avgS, 0);
    assert.equal(empty.matrix.worstGapRow, null);
    assert.equal(empty.matrix.predicate.code, "NO_DATA");
    assert.equal(empty.matrix.rows.length, 21);
    assert.equal(empty.byProject.length, 0);
  });

  it("maps CSI quality predicate boundaries accurately", () => {
    assert.equal(getCsiQualityPredicate(0, false).code, "NO_DATA");
    assert.equal(getCsiQualityPredicate(81.25, true).code, "SANGAT_PUAS");
    assert.equal(getCsiQualityPredicate(81.24, true).code, "PUAS");
    assert.equal(getCsiQualityPredicate(62.5, true).code, "PUAS");
    assert.equal(getCsiQualityPredicate(62.49, true).code, "CUKUP");
    assert.equal(getCsiQualityPredicate(43.75, true).code, "CUKUP");
    assert.equal(getCsiQualityPredicate(43.74, true).code, "KURANG");
  });

  it("filters cross-year WIB periods accurately (including UTC->WIB New Year boundary) and aggregates per project", () => {
    // 2025-12-31T18:30:00Z = 2026-01-01T01:30:00+07:00 WIB -> Jan 2026
    assert.deepEqual(toWibPeriod("2025-12-31T18:30:00.000Z"), { year: 2026, month: 1 });

    // Rentang lintas tahun: Nov 2025 s.d. Feb 2026 -> mencakup srv-1, srv-2, srv-3 (mengeluarkan srv-4 Mar 2026)
    const crossYear = calculateCsiSummary(SAMPLE_SURVEYS, {
      fromYear: 2025,
      fromMonth: 11,
      toYear: 2026,
      toMonth: 2,
    });
    assert.equal(crossYear.matrix.respondentCount, 3);
    assert.equal(crossYear.byProject.length, 2);
    assert.equal(crossYear.byProject[0].projectCode, "CTR-LRS-2026-001");
    assert.equal(crossYear.byProject[0].respondentCount, 2);
    assert.equal(crossYear.byProject[1].projectCode, "CTR-LRS-2026-014");
    assert.equal(crossYear.byProject[1].respondentCount, 1);

    // Filter khusus GENERAL -> hanya srv-4
    const generalOnly = calculateCsiSummary(SAMPLE_SURVEYS, { projectId: "GENERAL" });
    assert.equal(generalOnly.matrix.respondentCount, 1);
    assert.equal(generalOnly.byProject.length, 1);
    assert.equal(generalOnly.byProject[0].isGeneral, true);
    assert.equal(generalOnly.matrix.csiTotal, 100);

    // Pastikan Prisma where clause lintas tahun (2024-10 s.d. 2026-02) menghasilkan 3 cabang OR terindeks
    const whereClause = buildSurveyCsiWhereClause({
      projectId: "proj-1",
      fromYear: 2024,
      fromMonth: 10,
      toYear: 2026,
      toMonth: 2,
    });
    assert.ok(Array.isArray(whereClause.AND));
    const orPart = whereClause.AND.find((c) => "OR" in c);
    assert.ok(orPart && Array.isArray(orPart.OR));
    assert.equal(orPart.OR.length, 3);
  });
});

describe("CORE-02 — Redis Caching, Invalidation & Graceful Fallback", () => {
  after(async () => {
    await disconnectRedis();
  });

  it("produces deterministic cache keys independent of whitespace/casing", () => {
    const k1 = buildCsiCacheKey({ projectId: "all", category: "all", fromYear: 2025, fromMonth: 11, toYear: 2026, toMonth: 2 }, 1);
    const k2 = buildCsiCacheKey({ projectId: undefined, category: null, fromYear: 2025, fromMonth: 11, toYear: 2026, toMonth: 2 }, 1);
    assert.equal(k1, k2);
    assert.equal(k1, "kawan:csi:v1:proj=all:cat=all:from=2025-11:to=2026-02");
  });

  it("caches analytics in Redis (MISS -> HIT -> invalidate -> MISS) when Redis is active", async (t) => {
    const redis = getRedisClient();
    const ready = await ensureRedisConnected(redis);
    if (!ready) {
      t.skip("Redis tidak aktif; melewati live Redis cache test.");
      return;
    }

    const testPrefix = `kawan:csi:test:${randomUUID().slice(0, 8)}`;
    let dbCallCount = 0;

    const fakePrisma = {
      surveyResponse: {
        findMany: async () => {
          dbCallCount += 1;
          return SAMPLE_SURVEYS.slice(0, 2).map((s) => ({
            id: s.id ?? "x",
            projectId: s.projectId ?? null,
            projectCodeSnapshot: s.projectCode ?? null,
            projectNameSnapshot: s.projectName ?? "",
            category: s.category ?? "A",
            submittedAt: s.submittedAt ? new Date(s.submittedAt) : new Date("2025-11-15T05:00:00.000Z"),
            periodYear: s.periodYear ?? 2026,
            periodMonth: s.periodMonth ?? 1,
            answers: s.answers.map((a) => ({
              indicatorCode: a.indicatorCode,
              importanceScore: a.importanceScore,
              satisfactionScore: a.satisfactionScore,
              lowScoreReason: a.lowScoreReason ?? null,
            })),
          }));
        },
      },
    } as unknown as PrismaClient;

    try {
      const filter = { category: "A" as const, fromYear: 2025, fromMonth: 11, toYear: 2026, toMonth: 1 };

      // 1. MISS -> baca DB + simpan Redis
      const first = await getCsiAnalytics(filter, {
        prismaClient: fakePrisma,
        redisClient: redis,
        cachePrefix: testPrefix,
        cacheTtlSeconds: 60,
      });
      assert.equal(first.cacheStatus, "MISS");
      assert.equal(dbCallCount, 1);
      assert.equal(first.matrix.respondentCount, 2);

      // 2. HIT -> baca Redis tanpa memanggil DB lagi
      const second = await getCsiAnalytics(filter, {
        prismaClient: fakePrisma,
        redisClient: redis,
        cachePrefix: testPrefix,
      });
      assert.equal(second.cacheStatus, "HIT");
      assert.equal(dbCallCount, 1);
      assert.equal(second.matrix.csiTotal, first.matrix.csiTotal);

      // 3. Invalidasi otomatis -> versi naik & key lama terhapus
      const inv = await invalidateCsiCache({ redisClient: redis, prefix: testPrefix });
      assert.equal(inv.invalidated, true);
      assert.ok((inv.newVersion ?? 0) >= 2);
      assert.ok(inv.deletedKeys >= 1);

      // 4. Setelah invalidasi -> MISS lagi dan memanggil DB
      const third = await getCsiAnalytics(filter, {
        prismaClient: fakePrisma,
        redisClient: redis,
        cachePrefix: testPrefix,
      });
      assert.equal(third.cacheStatus, "MISS");
      assert.equal(dbCallCount, 2);
    } finally {
      await invalidateCsiCache({ redisClient: redis, prefix: testPrefix });
      await redis.del(`${testPrefix}:version`);
    }
  });

  it("falls back gracefully to MySQL calculation when Redis is unreachable", async () => {
    const unreachableRedis = createRedisClient("redis://127.0.0.1:63999", {
      connectTimeout: 200,
      retryStrategy: () => null,
    });

    const fakePrisma = {
      surveyResponse: {
        findMany: async () => [
          {
            id: "srv-fallback",
            projectId: null,
            projectCodeSnapshot: "GENERAL",
            projectNameSnapshot: "Survei Umum (Non-Kontrak)",
            category: "C",
            submittedAt: new Date("2026-03-10T05:00:00.000Z"),
            periodYear: 2026,
            periodMonth: 3,
            answers: [{ indicatorCode: "C1", importanceScore: 5, satisfactionScore: 4, lowScoreReason: null }],
          },
        ],
      },
    } as unknown as PrismaClient;

    try {
      const result = await getCsiAnalytics(
        { category: "C" },
        { prismaClient: fakePrisma, redisClient: unreachableRedis },
      );
      assert.equal(result.cacheStatus, "BYPASS");
      assert.equal(result.matrix.respondentCount, 1);
      assert.equal(result.matrix.csiTotal, 80);

      const inv = await invalidateCsiCache({ redisClient: unreachableRedis });
      assert.equal(inv.invalidated, false);
    } finally {
      await disconnectRedis(unreachableRedis);
    }
  });
});
