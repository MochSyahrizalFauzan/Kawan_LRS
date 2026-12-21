import { MasterDataRepository } from "./master-data.repository.js";

/**
 * MOD-06 Service — Master Proyek dan Personel Pendamping
 * Lapisan logika bisnis, RBAC, WIB (Asia/Jakarta), dan Audit Trail.
 */
export class MasterDataService {
  constructor(private readonly repository: MasterDataRepository = new MasterDataRepository()) {}

  getModuleMetadata(): { moduleCode: string; status: "scaffolded" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "scaffolded",
    };
  }
}