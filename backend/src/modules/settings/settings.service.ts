import { SettingsRepository } from "./settings.repository.js";

/**
 * MOD-07 Service — Konfigurasi notifikasi email, target CSI, uji kirim, dan log pengiriman
 * Lapisan logika bisnis, RBAC, WIB (Asia/Jakarta), dan Audit Trail.
 */
export class SettingsService {
  constructor(private readonly repository: SettingsRepository = new SettingsRepository()) {}

  getModuleMetadata(): { moduleCode: string; status: "scaffolded" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "scaffolded",
    };
  }
}