import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AnalyticsService } from "./analytics.service.js";

describe("MOD-02 (analytics) scaffold", () => {
  it("exposes CSR service metadata", () => {
    const service = new AnalyticsService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-02",
      status: "scaffolded",
    });
  });
});