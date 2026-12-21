import type { Prisma, PrismaClient } from "@prisma/client";
import type { Redis } from "ioredis";
import { prisma as defaultPrisma } from "../prisma.js";
import {
  DEFAULT_CSI_CACHE_PREFIX,
  DEFAULT_CSI_CACHE_TTL_SECONDS,
  getCachedCsiSummary,
  setCachedCsiSummary,
} from "./cache.js";
import {
  calculateCsiSummary,
  normalizeCsiFilter,
  type CsiFilterParams,
  type CsiSummaryResult,
  type CsiSurveyInput,
} from "./calculator.js";

/**
 * Membangun klausa `where` Prisma yang ramah indeks komposit MySQL
 * (`@@index([periodYear, periodMonth, projectId])`) untuk filter proyek, kategori,
 * serta rentang periode bulan–tahun WIB (termasuk lintas tahun).
 */
export function buildSurveyCsiWhereClause(rawFilter: CsiFilterParams = {}): Prisma.SurveyResponseWhereInput {
  const filter = normalizeCsiFilter(rawFilter);
  const andClauses: Prisma.SurveyResponseWhereInput[] = [];

  if (filter.projectId === "GENERAL") {
    andClauses.push({ projectId: null });
  } else if (filter.projectId) {
    andClauses.push({ projectId: filter.projectId });
  }

  if (filter.category) {
    andClauses.push({ category: filter.category });
  }

  if (filter.fromYear !== null && filter.toYear !== null) {
    const fromMonth = filter.fromMonth ?? 1;
    const toMonth = filter.toMonth ?? 12;

    if (filter.fromYear === filter.toYear) {
      andClauses.push({
        periodYear: filter.fromYear,
        periodMonth: {
          gte: fromMonth,
          lte: toMonth,
        },
      });
    } else {
      const rangeBranches: Prisma.SurveyResponseWhereInput[] = [
        {
          periodYear: filter.fromYear,
          periodMonth: { gte: fromMonth },
        },
        {
          periodYear: filter.toYear,
          periodMonth: { lte: toMonth },
        },
      ];

      if (filter.toYear - filter.fromYear > 1) {
        rangeBranches.push({
          periodYear: {
            gt: filter.fromYear,
            lt: filter.toYear,
          },
        });
      }

      andClauses.push({ OR: rangeBranches });
    }
  }

  return andClauses.length > 0 ? { AND: andClauses } : {};
}

export interface GetCsiAnalyticsOptions {
  readonly prismaClient?: PrismaClient;
  readonly redisClient?: Redis | null;
  readonly cachePrefix?: string;
  readonly cacheTtlSeconds?: number;
  readonly bypassCache?: boolean;
}

export interface CsiAnalyticsResponse extends CsiSummaryResult {
  readonly cacheStatus: "HIT" | "MISS" | "BYPASS";
}

/**
 * Mengambil analitik CSI dari cache Redis (jika aktif & hit), atau menghitung langsung
 * dari MySQL via Prisma lalu menyimpannya ke Redis secara otomatis (dengan fallback penuh bila Redis mati).
 */
export async function getCsiAnalytics(
  filter: CsiFilterParams = {},
  options: GetCsiAnalyticsOptions = {},
): Promise<CsiAnalyticsResponse> {
  const cachePrefix = options.cachePrefix ?? DEFAULT_CSI_CACHE_PREFIX;
  const cacheTtlSeconds = options.cacheTtlSeconds ?? DEFAULT_CSI_CACHE_TTL_SECONDS;
  const bypassCache = options.bypassCache ?? false;

  if (!bypassCache) {
    const cached = await getCachedCsiSummary(filter, {
      redisClient: options.redisClient,
      prefix: cachePrefix,
    });
    if (cached) {
      return {
        ...cached.data,
        cacheStatus: "HIT",
      };
    }
  }

  const prismaClient = options.prismaClient ?? defaultPrisma;
  const where = buildSurveyCsiWhereClause(filter);

  const responses = await prismaClient.surveyResponse.findMany({
    where,
    select: {
      id: true,
      projectId: true,
      projectCodeSnapshot: true,
      projectNameSnapshot: true,
      category: true,
      submittedAt: true,
      periodYear: true,
      periodMonth: true,
      answers: {
        select: {
          indicatorCode: true,
          importanceScore: true,
          satisfactionScore: true,
          lowScoreReason: true,
        },
      },
    },
  });

  const surveyInputs: CsiSurveyInput[] = responses.map((resp) => ({
    id: resp.id,
    projectId: resp.projectId,
    projectCode: resp.projectCodeSnapshot,
    projectName: resp.projectNameSnapshot,
    category: resp.category,
    submittedAt: resp.submittedAt,
    periodYear: resp.periodYear,
    periodMonth: resp.periodMonth,
    answers: resp.answers,
  }));

  const summary = calculateCsiSummary(surveyInputs, filter);

  let cacheStatus: "MISS" | "BYPASS" = bypassCache ? "BYPASS" : "MISS";
  if (!bypassCache) {
    const stored = await setCachedCsiSummary(filter, summary, {
      redisClient: options.redisClient,
      prefix: cachePrefix,
      ttlSeconds: cacheTtlSeconds,
    });
    if (!stored) {
      cacheStatus = "BYPASS";
    }
  }

  return {
    ...summary,
    cacheStatus,
  };
}
