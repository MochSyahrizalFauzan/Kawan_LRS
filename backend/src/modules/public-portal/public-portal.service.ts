import { PublicPortalRepository } from "./public-portal.repository.js";

/**
 * MOD-01 Service — Gateway publik, Survei FRM-QOP-06-02, Keluhan satu arah, dan resolver QR
 * Lapisan logika bisnis, RBAC, WIB (Asia/Jakarta), dan Audit Trail.
 */
export class PublicPortalService {
  constructor(private readonly repository: PublicPortalRepository = new PublicPortalRepository()) {}

  getModuleMetadata(): { moduleCode: string; status: "scaffolded" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "scaffolded",
    };
  }
}