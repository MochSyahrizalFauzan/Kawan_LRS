import { SurveysRepository } from "./surveys.repository.js";

/**
 * MOD-03 Service — Rekap responden survei, sorotan skor < 4, edit metadata, dan import/rollback survei
 * Lapisan logika bisnis, RBAC, WIB (Asia/Jakarta), dan Audit Trail.
 */
export class SurveysService {
  constructor(private readonly repository: SurveysRepository = new SurveysRepository()) {}

  getModuleMetadata(): { moduleCode: string; status: "scaffolded" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "scaffolded",
    };
  }
}