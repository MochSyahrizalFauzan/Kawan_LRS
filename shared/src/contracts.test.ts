import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ALL_SURVEY_INDICATORS,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_CATALOG,
  PERMISSION_KEYS,
  resolveEffectivePermissions,
  SURVEY_CATEGORIES,
  SurveyIndicatorAnswerSchema,
  SYSTEM_ROLES,
} from "./index.js";

describe("@kawan-lrs/shared domain invariants", () => {
  it("defines 3 categories and 21 indicators for FRM-QOP-06-02", () => {
    assert.equal(SURVEY_CATEGORIES.length, 3);
    assert.equal(ALL_SURVEY_INDICATORS.length, 21);
    assert.equal(SURVEY_CATEGORIES[0].indicators.length, 5);
    assert.equal(SURVEY_CATEGORIES[1].indicators.length, 11);
    assert.equal(SURVEY_CATEGORIES[2].indicators.length, 5);
  });

  it("defines 5 roles and 31 permission keys with Audit Hard-Lock on survey.delete", () => {
    assert.equal(SYSTEM_ROLES.length, 5);
    assert.equal(PERMISSION_KEYS.length, 31);
    assert.equal(PERMISSION_CATALOG.length, 31);

    for (const permissions of Object.values(DEFAULT_ROLE_PERMISSIONS)) {
      assert.equal(permissions.includes("survey.delete"), false);
    }

    const effective = resolveEffectivePermissions(DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN, {
      "survey.delete": true,
    });
    assert.equal(effective.has("survey.delete"), false);
  });

  it("requires a reason when satisfaction score is below 4", () => {
    const invalidLow = SurveyIndicatorAnswerSchema.safeParse({
      indicatorCode: "A1",
      importance: 5,
      satisfaction: 3,
      reason: "kurang",
    });
    assert.equal(invalidLow.success, false);

    const validLow = SurveyIndicatorAnswerSchema.safeParse({
      indicatorCode: "A1",
      importance: 5,
      satisfaction: 3,
      reason: "Respon komunikasi perlu dipercepat pada jam kerja proyek.",
    });
    assert.equal(validLow.success, true);

    const validHigh = SurveyIndicatorAnswerSchema.safeParse({
      indicatorCode: "B1",
      importance: 4,
      satisfaction: 4,
    });
    assert.equal(validHigh.success, true);
  });
});
