import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { QrLinksService } from "./qr-links.service.js";

describe("MOD-05 (qr-links) scaffold", () => {
  it("exposes CSR service metadata", () => {
    const service = new QrLinksService();
    assert.deepEqual(service.getModuleMetadata(), {
      moduleCode: "MOD-05",
      status: "scaffolded",
    });
  });
});