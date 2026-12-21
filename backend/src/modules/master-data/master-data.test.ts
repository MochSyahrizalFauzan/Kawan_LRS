import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MasterDataService } from "./master-data.service.js";

describe("MOD-06 (master-data) scaffold", () => {
  it("exposes CSR service metadata", () => {
    const service = new MasterDataService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-06",
      status: "scaffolded",
    });
  });
});