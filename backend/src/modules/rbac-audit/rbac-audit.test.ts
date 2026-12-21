import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RbacAuditService } from "./rbac-audit.service.js";

describe("MOD-08 (rbac-audit) scaffold", () => {
  it("exposes CSR service metadata", () => {
    const service = new RbacAuditService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-08",
      status: "scaffolded",
    });
  });
});