import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PublicPortalService } from "./public-portal.service.js";

describe("MOD-01 (public-portal) scaffold", () => {
  it("exposes CSR service metadata", () => {
    const service = new PublicPortalService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-01",
      status: "scaffolded",
    });
  });
});