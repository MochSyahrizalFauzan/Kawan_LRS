import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { HealthResponseSchema, SYSTEM_TIMEZONE } from "@kawan-lrs/shared";
import { createApp } from "../app.js";
import { sanitizeSpreadsheetCell } from "../core/excel-report/index.js";

describe("KAWAN LRS backend bootstrap", () => {
  it("GET /api/health returns valid WIB health payload", async () => {
    const app = createApp();
    const server = app.listen(0);

    try {
      const address = server.address() as AddressInfo;
      const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
      assert.equal(response.status, 200);

      const json = await response.json();
      const parsed = HealthResponseSchema.parse(json);
      assert.equal(parsed.status, "ok");
      assert.equal(parsed.timezone, SYSTEM_TIMEZONE);
      assert.ok(parsed.timestampWib.endsWith("+07:00"));
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });

  it("CORE-03 sanitizes formula injection prefixes", () => {
    assert.equal(sanitizeSpreadsheetCell("=SUM(1,2)"), "'=SUM(1,2)");
    assert.equal(sanitizeSpreadsheetCell("+1+1"), "'+1+1");
    assert.equal(sanitizeSpreadsheetCell("-2+3"), "'-2+3");
    assert.equal(sanitizeSpreadsheetCell("@cmd"), "'@cmd");
    assert.equal(sanitizeSpreadsheetCell("\t=1"), "'\t=1");
    assert.equal(sanitizeSpreadsheetCell("PT Len Railway Systems"), "PT Len Railway Systems");
  });
});
