/**
 * KAWAN LRS — Matriks 5 Peran & 31 Permission Key Dinamis
 * Mengacu pada SDLC.docx Lampiran 1 (Roles and Permissions Matrix) & Lampiran 2.
 *
 * Invariant Wajib:
 * - Audit Hard-Lock: `survey.delete` bernilai false untuk seluruh peran bawaan.
 * - Anti-Lockout: Akun Super Admin aktif terakhir tidak boleh dicabut/dihapus.
 */

export const ROLE_CODES = [
  "SUPER_ADMIN",
  "ADMIN_SISMAN",
  "PIC_PROYEK_AM",
  "VIEWER_MANAJEMEN",
  "PUBLIC_CLIENT",
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];

export interface RoleDefinition {
  readonly code: RoleCode;
  readonly name: string;
  readonly unit: string;
  readonly isInternal: boolean;
  readonly isSuperAdmin: boolean;
  readonly description: string;
}

export const SYSTEM_ROLES: readonly RoleDefinition[] = [
  {
    code: "SUPER_ADMIN",
    name: "Super Admin",
    unit: "Departemen Sistem Informasi (Dep. SI)",
    isInternal: true,
    isSuperAdmin: true,
    description:
      "Tata kelola sistem penuh, user provisioning, manajemen peran & override RBAC, serta Audit Trail Global.",
  },
  {
    code: "ADMIN_SISMAN",
    name: "Administrator / SisMan",
    unit: "Unit Sistem Manajemen (Dep. GRCMS)",
    isInternal: true,
    isSuperAdmin: false,
    description:
      "Pengelola operasional mutu: survei, matriks CSI, Kanban SLA & RCA/CAPA, import/export Excel, master data, dan notifikasi.",
  },
  {
    code: "PIC_PROYEK_AM",
    name: "PIC Proyek / AM",
    unit: "PIC Proyek & Account Manager",
    isInternal: true,
    isSuperAdmin: false,
    description:
      "Memantau progres survei proyek, membuat & mengunduh QR Code proyek, dan menerima notifikasi terkait.",
  },
  {
    code: "VIEWER_MANAJEMEN",
    name: "Viewer Manajemen",
    unit: "Manajemen / Pimpinan Perusahaan",
    isInternal: true,
    isSuperAdmin: false,
    description:
      "Pemantauan eksekutif Dashboard CSI, peninjauan Kanban SLA/RCA-CAPA, dan unduh laporan evaluasi.",
  },
  {
    code: "PUBLIC_CLIENT",
    name: "Pelanggan (Publik)",
    unit: "Klien Proyek PT Len Railway Systems",
    isInternal: false,
    isSuperAdmin: false,
    description:
      "Akses Zero-Login untuk mengisi Survei Kepuasan (FRM-QOP-06-02) dan mengirim Keluhan satu arah.",
  },
] as const;

export const PERMISSION_KEYS = [
  // MOD-01: Portal Publik (4)
  "public.survey.submit",
  "public.survey.low_score_reason",
  "public.complaint.submit",
  "public.confirmation.view",

  // MOD-02: Dashboard & Analitik (3)
  "dashboard.view",
  "dashboard.filter",
  "dashboard.export",

  // MOD-03: Data Survei & Matriks CSI (5)
  "survey.view",
  "survey.progress.view",
  "survey.metadata.update",
  "survey.delete",
  "survey.import",

  // MOD-04: Keluhan, Kanban SLA & RCA/CAPA (6)
  "complaint.view",
  "complaint.create",
  "complaint.manage",
  "complaint.delete",
  "complaint.import",
  "complaint.export",

  // MOD-05: QR Code & Tautan Proyek (4)
  "qr.view",
  "qr.create",
  "qr.download",
  "qr.delete",

  // MOD-06: Master Data Proyek & Personel (2)
  "master.view",
  "master.manage",

  // MOD-07: Pengaturan & Notifikasi (4)
  "settings.notifications.manage",
  "settings.system.manage",
  "notifications.survey.receive",
  "notifications.complaint.receive",

  // MOD-08: RBAC & Audit Trail (3)
  "rbac.roles.manage",
  "rbac.user_override.manage",
  "audit.view",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export interface PermissionDefinition {
  readonly key: PermissionKey;
  readonly moduleCode:
    | "MOD-01"
    | "MOD-02"
    | "MOD-03"
    | "MOD-04"
    | "MOD-05"
    | "MOD-06"
    | "MOD-07"
    | "MOD-08";
  readonly label: string;
  readonly auditHardLocked?: boolean;
}

export const PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  // MOD-01: Portal Publik (4)
  { key: "public.survey.submit", moduleCode: "MOD-01", label: "Mengisi & mengirim Survei Kepuasan" },
  { key: "public.survey.low_score_reason", moduleCode: "MOD-01", label: "Mengisi alasan wajib jika skor kepuasan < 4" },
  { key: "public.complaint.submit", moduleCode: "MOD-01", label: "Mengirim Keluhan Pelanggan" },
  { key: "public.confirmation.view", moduleCode: "MOD-01", label: "Menerima bukti konfirmasi resmi" },

  // MOD-02: Dashboard (3)
  { key: "dashboard.view", moduleCode: "MOD-02", label: "Melihat ringkasan eksekutif, Gauge CSI & tren periode" },
  { key: "dashboard.filter", moduleCode: "MOD-02", label: "Filter data per proyek & rentang bulan–tahun" },
  { key: "dashboard.export", moduleCode: "MOD-02", label: "Mengunduh laporan evaluasi & periodik (Excel/PDF/CSV)" },

  // MOD-03: Data Survei & Matriks CSI (5)
  { key: "survey.view", moduleCode: "MOD-03", label: "Meninjau data survei, matriks CSI & alasan skor < 4" },
  { key: "survey.progress.view", moduleCode: "MOD-03", label: "Memantau progres pengisian form kepuasan proyek" },
  { key: "survey.metadata.update", moduleCode: "MOD-03", label: "Mengubah metadata responden survei" },
  {
    key: "survey.delete",
    moduleCode: "MOD-03",
    label: "Menghapus data responden survei (Audit Hard-Lock)",
    auditHardLocked: true,
  },
  { key: "survey.import", moduleCode: "MOD-03", label: "Melakukan import batch Excel data survei" },

  // MOD-04: Keluhan, Kanban SLA & RCA/CAPA (6)
  { key: "complaint.view", moduleCode: "MOD-04", label: "Melihat daftar tiket keluhan & status SLA" },
  { key: "complaint.create", moduleCode: "MOD-04", label: "Menambah keluhan secara manual" },
  { key: "complaint.manage", moduleCode: "MOD-04", label: "Mengelola papan Kanban SLA & mengisi RCA/CAPA" },
  { key: "complaint.delete", moduleCode: "MOD-04", label: "Menghapus tiket keluhan" },
  { key: "complaint.import", moduleCode: "MOD-04", label: "Melakukan import batch Excel data keluhan" },
  { key: "complaint.export", moduleCode: "MOD-04", label: "Mengunduh laporan rekap keluhan" },

  // MOD-05: QR Code & Tautan Proyek (4)
  { key: "qr.view", moduleCode: "MOD-05", label: "Melihat riwayat tautan QR & log sesi kunjungan" },
  { key: "qr.create", moduleCode: "MOD-05", label: "Membuat tautan & QR Code proyek baru" },
  { key: "qr.download", moduleCode: "MOD-05", label: "Mengunduh Kartu QR Code proyek (PNG siap cetak)" },
  { key: "qr.delete", moduleCode: "MOD-05", label: "Menghapus riwayat tautan QR" },

  // MOD-06: Master Data Proyek & Personel (2)
  { key: "master.view", moduleCode: "MOD-06", label: "Melihat daftar proyek & personel (filter / dropdown)" },
  { key: "master.manage", moduleCode: "MOD-06", label: "Menambah, mengubah & menghapus master proyek/personel" },

  // MOD-07: Pengaturan & Notifikasi (4)
  { key: "settings.notifications.manage", moduleCode: "MOD-07", label: "Mengelola konfigurasi notifikasi email" },
  { key: "settings.system.manage", moduleCode: "MOD-07", label: "Mengatur target skor CSI & pengaturan sistem" },
  { key: "notifications.survey.receive", moduleCode: "MOD-07", label: "Menerima notifikasi survei masuk" },
  { key: "notifications.complaint.receive", moduleCode: "MOD-07", label: "Menerima notifikasi keluhan masuk" },

  // MOD-08: RBAC & Audit Trail (3)
  { key: "rbac.roles.manage", moduleCode: "MOD-08", label: "Mengatur peran & matriks izin (RBAC Dinamis)" },
  { key: "rbac.user_override.manage", moduleCode: "MOD-08", label: "Melakukan override hak akses per akun" },
  { key: "audit.view", moduleCode: "MOD-08", label: "Meninjau & mengunduh Audit Trail global" },
] as const;

export const AUDIT_HARD_LOCKED_PERMISSIONS: readonly PermissionKey[] = ["survey.delete"] as const;

export const DEFAULT_ROLE_PERMISSIONS: Readonly<Record<RoleCode, readonly PermissionKey[]>> = {
  SUPER_ADMIN: [
    "dashboard.view",
    "survey.view",
    "survey.progress.view",
    "complaint.view",
    "qr.view",
    "qr.create",
    "qr.download",
    "qr.delete",
    "master.view",
    "master.manage",
    "settings.notifications.manage",
    "settings.system.manage",
    "rbac.roles.manage",
    "rbac.user_override.manage",
    "audit.view",
  ],
  ADMIN_SISMAN: [
    "dashboard.view",
    "dashboard.filter",
    "dashboard.export",
    "survey.view",
    "survey.progress.view",
    "survey.metadata.update",
    "survey.import",
    "complaint.view",
    "complaint.create",
    "complaint.manage",
    "complaint.delete",
    "complaint.import",
    "complaint.export",
    "qr.view",
    "qr.create",
    "qr.download",
    "master.view",
    "master.manage",
    "settings.notifications.manage",
    "settings.system.manage",
    "notifications.survey.receive",
    "notifications.complaint.receive",
  ],
  PIC_PROYEK_AM: [
    "survey.progress.view",
    "qr.view",
    "qr.create",
    "qr.download",
    "master.view",
    "notifications.survey.receive",
    "notifications.complaint.receive",
  ],
  VIEWER_MANAJEMEN: [
    "dashboard.view",
    "dashboard.filter",
    "dashboard.export",
    "survey.view",
    "survey.progress.view",
    "complaint.view",
    "complaint.manage",
    "complaint.export",
    "master.view",
    "notifications.complaint.receive",
  ],
  PUBLIC_CLIENT: [
    "public.survey.submit",
    "public.survey.low_score_reason",
    "public.complaint.submit",
    "public.confirmation.view",
  ],
} as const;

export type PermissionOverrides = Partial<Record<PermissionKey, boolean>>;

/**
 * Menghitung daftar permission efektif dari role dasar + override per user,
 * dengan tetap menghormati Audit Hard-Lock untuk `survey.delete`.
 */
export function resolveEffectivePermissions(
  rolePermissions: readonly PermissionKey[],
  overrides: PermissionOverrides = {},
): Set<PermissionKey> {
  const effective = new Set<PermissionKey>(rolePermissions);

  for (const [key, allowed] of Object.entries(overrides) as [PermissionKey, boolean | undefined][]) {
    if (allowed === undefined) continue;
    if (allowed) {
      effective.add(key);
    } else {
      effective.delete(key);
    }
  }

  // Audit Hard-Lock: data responden survei tidak boleh dihapus
  for (const locked of AUDIT_HARD_LOCKED_PERMISSIONS) {
    effective.delete(locked);
  }

  return effective;
}
