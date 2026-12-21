import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_ROLE_PERMISSIONS } from "@kawan-lrs/shared";
import { getOppositeLanguage, parseLanguage } from "./i18n.js";
import { hasAnyPermission, hasPermission } from "./rbac.js";

describe("@kawan-lrs/frontend core helpers", () => {
  it("parses and toggles ID | EN language safely", () => {
    assert.equal(parseLanguage("en"), "en");
    assert.equal(parseLanguage("id"), "id");
    assert.equal(parseLanguage("invalid"), "id");
    assert.equal(getOppositeLanguage("id"), "en");
    assert.equal(getOppositeLanguage("en"), "id");
  });

  it("evaluates RBAC permissions with Audit Hard-Lock", () => {
    const adminCtx = {
      rolePermissions: DEFAULT_ROLE_PERMISSIONS.ADMIN_SISMAN,
      overrides: { "survey.delete": true },
    };

    assert.equal(hasPermission(adminCtx, "dashboard.view"), true);
    assert.equal(hasPermission(adminCtx, "survey.delete"), false);
    assert.equal(hasAnyPermission(adminCtx, ["rbac.roles.manage", "complaint.manage"]), true);
    assert.equal(hasPermission(null, "dashboard.view"), false);
  });
});
