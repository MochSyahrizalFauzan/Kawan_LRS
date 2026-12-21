import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SurveysService } from "./surveys.service.js";

describe("MOD-03 (surveys) scaffold", () => {
  it("exposes CSR service metadata", () => {
    const service = new SurveysService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-03",
      status: "scaffolded",
    });
  });
});