import { ComplaintsRepository } from "./complaints.repository.js";

/**
 * MOD-04 Service — Manajemen keluhan (Tabel & Kanban SLA 48 jam), RCA/CAPA, dan import/rollback keluhan
 * Lapisan logika bisnis, RBAC, WIB (Asia/Jakarta), dan Audit Trail.
 */
export class ComplaintsService {
  constructor(private readonly repository: ComplaintsRepository = new ComplaintsRepository()) {}

  getModuleMetadata(): { moduleCode: string; status: "scaffolded" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "scaffolded",
    };
  }
}