import {
  LOW_SATISFACTION_THRESHOLD,
  type IndicatorCode,
  type SurveyCategoryCode,
} from "@kawan-lrs/shared";
import {
  safeNum,
  type CsiAnswerInput,
  type CsiIndicatorRow,
  type CsiSurveyInput,
  type ScoreValue,
} from "./types.js";
import { INDICATOR_TO_CATEGORY } from "./wib-period.js";

export interface MutableScoreBucket {
  imp: Record<ScoreValue, number> & { count: number };
  sat: Record<ScoreValue, number> & { count: number };
  lowScoreCount: number;
}

export function createEmptyBucket(): MutableScoreBucket {
  return {
    imp: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, count: 0 },
    sat: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, count: 0 },
    lowScoreCount: 0,
  };
}

function isValidScore(val: number): val is ScoreValue {
  return Number.isInteger(val) && val >= 1 && val <= 5;
}

function recordAnswerIntoBucket(
  answer: CsiAnswerInput,
  categoryFilter: SurveyCategoryCode | null,
  buckets: Map<string, MutableScoreBucket>,
): { isLowScore: boolean } {
  const qCode = answer.indicatorCode.trim().toUpperCase();
  const actualPhase = INDICATOR_TO_CATEGORY.get(qCode);
  if (!actualPhase) return { isLowScore: false };
  if (categoryFilter && actualPhase !== categoryFilter) return { isLowScore: false };

  let bucket = buckets.get(qCode);
  if (!bucket) {
    bucket = createEmptyBucket();
    buckets.set(qCode, bucket);
  }

  if (isValidScore(answer.importanceScore)) {
    bucket.imp[answer.importanceScore] += 1;
    bucket.imp.count += 1;
  }

  if (!isValidScore(answer.satisfactionScore)) {
    return { isLowScore: false };
  }

  bucket.sat[answer.satisfactionScore] += 1;
  bucket.sat.count += 1;

  if (answer.satisfactionScore < LOW_SATISFACTION_THRESHOLD) {
    bucket.lowScoreCount += 1;
    return { isLowScore: true };
  }
  return { isLowScore: false };
}

export function collectIndicatorBuckets(
  surveys: readonly CsiSurveyInput[],
  categoryFilter: SurveyCategoryCode | null,
): {
  readonly buckets: Map<string, MutableScoreBucket>;
  readonly lowScoreResponseCount: number;
  readonly lowScoreAnswerCount: number;
} {
  const buckets = new Map<string, MutableScoreBucket>();
  let lowScoreResponseCount = 0;
  let lowScoreAnswerCount = 0;

  for (const survey of surveys) {
    let surveyHasLowScore = false;
    for (const answer of survey.answers) {
      const { isLowScore } = recordAnswerIntoBucket(answer, categoryFilter, buckets);
      if (isLowScore) {
        lowScoreAnswerCount += 1;
        surveyHasLowScore = true;
      }
    }
    if (surveyHasLowScore) {
      lowScoreResponseCount += 1;
    }
  }

  return { buckets, lowScoreResponseCount, lowScoreAnswerCount };
}

export function computeIndicatorRow(params: {
  readonly no: number;
  readonly indicator: { readonly code: IndicatorCode; readonly textId: string; readonly textEn: string };
  readonly category: { readonly code: SurveyCategoryCode; readonly nameId: string; readonly nameEn: string };
  readonly bucket: MutableScoreBucket;
}): CsiIndicatorRow {
  const { no, indicator, category, bucket } = params;
  const impDistMutable: Record<ScoreValue, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const satDistMutable: Record<ScoreValue, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let weightedImp = 0;
  let weightedSat = 0;

  for (const score of [1, 2, 3, 4, 5] as const) {
    const p = safeNum(bucket.imp.count > 0 ? (bucket.imp[score] / bucket.imp.count) * 100 : 0);
    const s = safeNum(bucket.sat.count > 0 ? (bucket.sat[score] / bucket.sat.count) * 100 : 0);
    impDistMutable[score] = p;
    satDistMutable[score] = s;
    weightedImp = safeNum(weightedImp + score * p);
    weightedSat = safeNum(weightedSat + score * s);
  }

  const indexI = safeNum(bucket.imp.count > 0 ? weightedImp / 5 : 0);
  const indexS = safeNum(bucket.sat.count > 0 ? weightedSat / 5 : 0);
  const hasRatings = bucket.imp.count > 0 || bucket.sat.count > 0;
  const gap = hasRatings ? safeNum(indexS - indexI) : 0;
  const impSatisf = safeNum(indexI * indexS);

  return {
    no,
    code: indicator.code,
    textId: indicator.textId,
    textEn: indicator.textEn,
    categoryCode: category.code,
    categoryNameId: category.nameId,
    categoryNameEn: category.nameEn,
    impCount: bucket.imp.count,
    satCount: bucket.sat.count,
    lowScoreCount: bucket.lowScoreCount,
    hasRatings,
    impCounts: {
      1: bucket.imp[1],
      2: bucket.imp[2],
      3: bucket.imp[3],
      4: bucket.imp[4],
      5: bucket.imp[5],
    },
    satCounts: {
      1: bucket.sat[1],
      2: bucket.sat[2],
      3: bucket.sat[3],
      4: bucket.sat[4],
      5: bucket.sat[5],
    },
    impDist: impDistMutable,
    satDist: satDistMutable,
    indexI,
    indexS,
    gap,
    impSatisf,
  };
}
