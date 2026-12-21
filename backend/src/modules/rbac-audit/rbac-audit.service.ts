import { RbacAuditRepository } from "./rbac-audit.repository.js";

/**
 * MOD-08 Service — User provisioning, 5 role + custom role, 31 permission, Anti-Lockout, dan Audit Trail
 * Lapisan logika bisnis, RBAC, WIB (Asia/Jakarta), dan Audit Trail.
 */
export class RbacAuditService {
  constructor(private readonly repository: RbacAuditRepository = new RbacAuditRepository()) {}

  getModuleMetadata(): { moduleCode: string; status: "scaffolded" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "scaffolded",
    };
  }
}