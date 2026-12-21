import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ComplaintsService } from "./complaints.service.js";

describe("MOD-04 (complaints) scaffold", () => {
  it("exposes CSR service metadata", () => {
    const service = new ComplaintsService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-04",
      status: "scaffolded",
    });
  });
});