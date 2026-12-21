import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SettingsService } from "./settings.service.js";

describe("MOD-07 (settings) scaffold", () => {
  it("exposes CSR service metadata", () => {
    const service = new SettingsService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-07",
      status: "scaffolded",
    });
  });
});