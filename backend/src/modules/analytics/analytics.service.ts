import { AnalyticsRepository } from "./analytics.repository.js";

/**
 * MOD-02 Service — Dashboard eksekutif, Gauge CSI, tren periode WIB, dan Matriks CSI
 * Lapisan logika bisnis, RBAC, WIB (Asia/Jakarta), dan Audit Trail.
 */
export class AnalyticsService {
  constructor(private readonly repository: AnalyticsRepository = new AnalyticsRepository()) {}

  getModuleMetadata(): { moduleCode: string; status: "scaffolded" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "scaffolded",
    };
  }
}