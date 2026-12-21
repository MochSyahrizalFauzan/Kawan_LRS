import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AUDIT_HARD_LOCKED_PERMISSIONS,
  COMPLAINT_SLA_HOURS,
  DEFAULT_ROLE_PERMISSIONS,
  LOW_SATISFACTION_THRESHOLD,
  PERMISSION_CATALOG,
  SMAP_ISO_37001_URL,
  SYSTEM_ROLES,
  SYSTEM_TIMEZONE,
} from "@kawan-lrs/shared";
import { PrismaClient, ProjectStatus, QrCategoryMode, QrLinkType, SettingValueType } from "@prisma/client";
import dotenv from "dotenv";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(currentDir, "../../.env");
const backendEnvPath = path.resolve(currentDir, "../.env");

if (existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath, override: false });
}
if (existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath, override: false });
}

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const;

/**
 * Menghasilkan hash password aman menggunakan Node.js built-in `scrypt` (memory-hard KDF)
 * dengan salt acak 16 byte per password. Format: `scrypt$<saltHex>$<derivedKeyHex>`.
 */
export function hashSeedPassword(plainPassword: string): string {
  const saltHex = randomBytes(16).toString("hex");
  const derivedHex = scryptSync(plainPassword, saltHex, SCRYPT_KEYLEN, SCRYPT_OPTIONS).toString("hex");
  return `scrypt$${saltHex}$${derivedHex}`;
}

/**
 * Memverifikasi password plaintext terhadap hash `scrypt$<saltHex>$<derivedKeyHex>`
 * secara constant-time (`timingSafeEqual`).
 */
export function verifySeedPassword(plainPassword: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) {
    return false;
  }
  const actualBuf = scryptSync(plainPassword, saltHex, SCRYPT_KEYLEN, SCRYPT_OPTIONS);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

export interface DefaultSystemSettingSeed {
  readonly key: string;
  readonly value: string;
  readonly valueType: SettingValueType;
  readonly category: string;
  readonly description: string;
}

export function buildDefaultSystemSettings(env: NodeJS.ProcessEnv = process.env): readonly DefaultSystemSettingSeed[] {
  return [
    {
      key: "csi.target_pct",
      value: "80.0",
      valueType: SettingValueType.NUMBER,
      category: "csi",
      description: "Target skor Customer Satisfaction Index (CSI) korporat PT Len Railway Systems (%).",
    },
    {
      key: "mail.driver",
      value: (env.MAIL_DRIVER ?? "log").trim() || "log",
      valueType: SettingValueType.STRING,
      category: "notifications",
      description: "Driver pengiriman email notifikasi aktif (log | smtp | resend | mailtarget).",
    },
    {
      key: "mail.from_name",
      value: (env.MAIL_FROM_NAME ?? "KAWAN LRS — PT Len Railway Systems").trim(),
      valueType: SettingValueType.STRING,
      category: "notifications",
      description: "Nama pengirim default email notifikasi KAWAN LRS.",
    },
    {
      key: "mail.from_address",
      value: (env.MAIL_FROM_ADDRESS ?? "no-reply@lrs.co.id").trim(),
      valueType: SettingValueType.STRING,
      category: "notifications",
      description: "Alamat email pengirim default KAWAN LRS.",
    },
    {
      key: "system.timezone",
      value: SYSTEM_TIMEZONE,
      valueType: SettingValueType.STRING,
      category: "system",
      description: "Zona waktu standar sistem untuk stempel waktu, filter periode, SLA, dan Audit Trail.",
    },
    {
      key: "system.smap_url",
      value: (env.NEXT_PUBLIC_SMAP_URL ?? SMAP_ISO_37001_URL).trim() || SMAP_ISO_37001_URL,
      valueType: SettingValueType.STRING,
      category: "system",
      description: "Tautan komitmen Sistem Manajemen Anti Penyuapan (SMAP ISO 37001) pada kartu konfirmasi klien.",
    },
    {
      key: "complaint.sla_hours",
      value: String(COMPLAINT_SLA_HOURS),
      valueType: SettingValueType.NUMBER,
      category: "system",
      description: "Target batas waktu penanganan keluhan pelanggan (jam, WIB).",
    },
    {
      key: "survey.low_score_threshold",
      value: String(LOW_SATISFACTION_THRESHOLD),
      valueType: SettingValueType.NUMBER,
      category: "csi",
      description: "Ambang skor kepuasan minimum sebelum responden wajib mengisi alasan (< nilai ini).",
    },
  ] as const;
}

export interface DemoProjectSeed {
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly contractNumber: string;
  readonly targetRespondentCount: number;
  readonly status: ProjectStatus;
}

/**
 * Referensi contoh Master Proyek dari prototipe `legacy-laravel/prototype_survey_LRS/resources/js/admin/demo-seeder.js`.
 */
export const DEMO_PROJECTS: readonly DemoProjectSeed[] = [
  {
    code: "CTR-LRS-2026-001",
    name: "Sistem Persinyalan Elektrik Lintas Manggarai - Bekasi",
    clientName: "PT Kereta Api Indonesia (Persero)",
    contractNumber: "CTR-LRS-2026-001",
    targetRespondentCount: 10,
    status: ProjectStatus.ACTIVE,
  },
  {
    code: "CTR-LRS-2026-014",
    name: "Upgrade Jaringan Telekomunikasi Operasi KRL Jabodetabek",
    clientName: "PT KAI Commuter",
    contractNumber: "CTR-LRS-2026-014",
    targetRespondentCount: 8,
    status: ProjectStatus.ACTIVE,
  },
  {
    code: "CTR-LRS-2025-032",
    name: "Pemasangan Platform Screen Door (PSD) Stasiun MRT Fase 2",
    clientName: "PT MRT Jakarta (Perseroda)",
    contractNumber: "CTR-LRS-2025-032",
    targetRespondentCount: 8,
    status: ProjectStatus.ACTIVE,
  },
  {
    code: "CTR-LRS-2025-078",
    name: "Pemeliharaan Berkala Interlocking & Gardu Traksi Lintas Jawa",
    clientName: "Ditjen Perkeretaapian Kemenhub",
    contractNumber: "CTR-LRS-2025-078",
    targetRespondentCount: 12,
    status: ProjectStatus.ACTIVE,
  },
  {
    code: "CTR-LRS-2024-105",
    name: "Modernisasi Sistem Persinyalan LRT Jabodebek Segmen Dukuh Atas",
    clientName: "PT Adhi Karya / KAI LRT",
    contractNumber: "CTR-LRS-2024-105",
    targetRespondentCount: 6,
    status: ProjectStatus.COMPLETED,
  },
] as const;

export interface DemoPersonnelSeed {
  readonly employeeCode: string;
  readonly name: string;
  readonly division: string;
  readonly whatsapp: string;
  readonly email: string;
}

/**
 * Referensi contoh Master Personel Pendamping dari prototipe `demo-seeder.js`.
 */
export const DEMO_PERSONNEL: readonly DemoPersonnelSeed[] = [
  {
    employeeCode: "LRS-PIC-001",
    name: "Ir. Dwi Suryanto, S.T.",
    division: "Divisi Rekayasa & Sistem Persinyalan",
    whatsapp: "081234567801",
    email: "dwi.suryanto@lrs.co.id",
  },
  {
    employeeCode: "LRS-PIC-002",
    name: "Annisa Rahmadani, M.T.",
    division: "Divisi Jaminan Kualitas & Layanan",
    whatsapp: "081234567802",
    email: "annisa.rahmadani@lrs.co.id",
  },
  {
    employeeCode: "LRS-PIC-003",
    name: "Reza Firmansyah, S.T.",
    division: "Divisi Telekomunikasi & SCADA Kereta",
    whatsapp: "081234567803",
    email: "reza.firmansyah@lrs.co.id",
  },
  {
    employeeCode: "LRS-PIC-004",
    name: "Fajar Nugraha, S.T.",
    division: "Divisi Pemeliharaan Fasilitas Operasi",
    whatsapp: "081234567804",
    email: "fajar.nugraha@lrs.co.id",
  },
  {
    employeeCode: "LRS-PIC-005",
    name: "Budi Santoso, Dipl.Eng.",
    division: "Divisi Konstruksi & K3L Lapangan",
    whatsapp: "081234567805",
    email: "budi.santoso@lrs.co.id",
  },
] as const;

export interface SeedSummary {
  readonly roles: number;
  readonly permissions: number;
  readonly rolePermissions: number;
  readonly superAdminEmail: string;
  readonly activeSuperAdminCount: number;
  readonly systemSettings: number;
  readonly projects: number;
  readonly personnel: number;
  readonly generalQrShortCode: string;
}

/**
 * Menjalankan seed database 100% idempotent menggunakan `upsert`.
 * Aman dijalankan berulang kali tanpa duplikasi maupun menimpa password Super Admin eksisting.
 */
export async function seedDatabase(
  client: PrismaClient,
  env: NodeJS.ProcessEnv = process.env,
): Promise<SeedSummary> {
  process.env.TZ = SYSTEM_TIMEZONE;

  const hardLockedSet = new Set<string>(AUDIT_HARD_LOCKED_PERMISSIONS);

  // 1. Seed 5 Peran Standar (SYSTEM_ROLES)
  const roleIdByCode = new Map<string, string>();
  for (const roleDef of SYSTEM_ROLES) {
    const role = await client.role.upsert({
      where: { code: roleDef.code },
      create: {
        code: roleDef.code,
        name: roleDef.name,
        unit: roleDef.unit,
        description: roleDef.description,
        isSystem: true,
        isInternal: roleDef.isInternal,
        isSuperAdmin: roleDef.isSuperAdmin,
      },
      update: {
        name: roleDef.name,
        unit: roleDef.unit,
        description: roleDef.description,
        isSystem: true,
        isInternal: roleDef.isInternal,
        isSuperAdmin: roleDef.isSuperAdmin,
      },
    });
    roleIdByCode.set(role.code, role.id);
  }

  // 2. Seed 31 Permission Key (PERMISSION_CATALOG)
  const permissionIdByKey = new Map<string, string>();
  for (const permDef of PERMISSION_CATALOG) {
    const isHardLocked = Boolean(permDef.auditHardLocked) || hardLockedSet.has(permDef.key);
    const perm = await client.permission.upsert({
      where: { key: permDef.key },
      create: {
        key: permDef.key,
        moduleCode: permDef.moduleCode,
        label: permDef.label,
        isAuditHardLocked: isHardLocked,
      },
      update: {
        moduleCode: permDef.moduleCode,
        label: permDef.label,
        isAuditHardLocked: isHardLocked,
      },
    });
    permissionIdByKey.set(perm.key, perm.id);
  }

  // 3. Seed Matriks Role-Permission Default sesuai Lampiran 1 SDLC.docx
  //    Audit Hard-Lock: `survey.delete` TIDAK BOLEH diberikan ke peran mana pun.
  let seededRolePermissionCount = 0;
  for (const roleDef of SYSTEM_ROLES) {
    const roleId = roleIdByCode.get(roleDef.code);
    if (!roleId) continue;

    const assignedKeys = DEFAULT_ROLE_PERMISSIONS[roleDef.code];
    for (const permKey of assignedKeys) {
      if (hardLockedSet.has(permKey)) {
        throw new Error(
          `Audit Hard-Lock violation: permission "${permKey}" cannot be seeded for role "${roleDef.code}".`,
        );
      }
      const permissionId = permissionIdByKey.get(permKey);
      if (!permissionId) continue;

      await client.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId,
            permissionId,
          },
        },
        create: {
          roleId,
          permissionId,
        },
        update: {},
      });
      seededRolePermissionCount += 1;
    }

    // Pastikan izin yang di-hard-lock (`survey.delete`) bersih dari seluruh peran bawaan
    for (const lockedKey of AUDIT_HARD_LOCKED_PERMISSIONS) {
      const lockedPermId = permissionIdByKey.get(lockedKey);
      if (lockedPermId) {
        await client.rolePermission.deleteMany({
          where: {
            roleId,
            permissionId: lockedPermId,
          },
        });
      }
    }
  }

  // 4. Seed Akun Super Admin Awal (Dep. SI) + Proteksi Anti-Lockout
  const superAdminRoleId = roleIdByCode.get("SUPER_ADMIN");
  if (!superAdminRoleId) {
    throw new Error("Role SUPER_ADMIN gagal di-seed.");
  }

  const superAdminEmail = (env.SEED_SUPER_ADMIN_EMAIL ?? "superadmin@lrs.co.id").trim().toLowerCase();
  const superAdminUsername = (env.SEED_SUPER_ADMIN_USERNAME ?? "superadmin").trim();
  const superAdminName = (env.SEED_SUPER_ADMIN_NAME ?? "Super Admin Dep. SI").trim();
  const superAdminPassword = env.SEED_SUPER_ADMIN_PASSWORD ?? "KawanLrs!2026";

  const superAdmin = await client.user.upsert({
    where: { email: superAdminEmail },
    create: {
      username: superAdminUsername,
      email: superAdminEmail,
      fullName: superAdminName,
      passwordHash: hashSeedPassword(superAdminPassword),
      roleId: superAdminRoleId,
      unit: "Departemen Sistem Informasi (Dep. SI)",
      isActive: true,
      isProtected: true,
    },
    update: {
      // Pertahankan passwordHash eksisting agar re-run seed tidak menimpa password yang sudah diganti
      roleId: superAdminRoleId,
      isActive: true,
      isProtected: true,
    },
  });

  // Verifikasi invariant Anti-Lockout: minimal 1 Super Admin aktif tersedia
  const activeSuperAdminCount = await client.user.count({
    where: {
      isActive: true,
      role: { isSuperAdmin: true },
    },
  });
  if (activeSuperAdminCount < 1) {
    throw new Error("Anti-Lockout violation: tidak ditemukan akun Super Admin aktif setelah seed.");
  }

  // 5. Seed Pengaturan Sistem Default (`system_settings`)
  const defaultSettings = buildDefaultSystemSettings(env);
  for (const setting of defaultSettings) {
    await client.systemSetting.upsert({
      where: { key: setting.key },
      create: {
        key: setting.key,
        value: setting.value,
        valueType: setting.valueType,
        category: setting.category,
        description: setting.description,
        updatedById: superAdmin.id,
      },
      update: {
        // Pertahankan nilai kustom admin jika setting sudah ada; hanya sinkronkan metadata
        valueType: setting.valueType,
        category: setting.category,
        description: setting.description,
      },
    });
  }

  // 6. Seed Contoh Master Proyek (dari prototipe demo-seeder.js)
  for (const project of DEMO_PROJECTS) {
    await client.project.upsert({
      where: { code: project.code },
      create: {
        code: project.code,
        name: project.name,
        clientName: project.clientName,
        contractNumber: project.contractNumber,
        targetRespondentCount: project.targetRespondentCount,
        status: project.status,
        source: "seed",
      },
      update: {
        name: project.name,
        clientName: project.clientName,
        contractNumber: project.contractNumber,
        targetRespondentCount: project.targetRespondentCount,
        status: project.status,
      },
    });
  }

  // 7. Seed Contoh Master Personel Pendamping (dari prototipe demo-seeder.js)
  for (const person of DEMO_PERSONNEL) {
    await client.personnel.upsert({
      where: { email: person.email },
      create: {
        employeeCode: person.employeeCode,
        name: person.name,
        division: person.division,
        whatsapp: person.whatsapp,
        email: person.email,
        isActive: true,
      },
      update: {
        employeeCode: person.employeeCode,
        name: person.name,
        division: person.division,
        whatsapp: person.whatsapp,
      },
    });
  }

  // 8. Seed Tautan QR Umum Default (`qr-general`)
  const generalQrShortCode = "qr-general";
  await client.qrLink.upsert({
    where: { shortCode: generalQrShortCode },
    create: {
      qrCodeLabel: "QR-GENERAL",
      shortCode: generalQrShortCode,
      title: "Tautan Survei Umum (Non-Kontrak)",
      type: QrLinkType.GENERAL,
      categoryMode: QrCategoryMode.OPEN,
      lockedCategory: null,
      projectId: null,
      personnelId: null,
      expiryPreset: "never",
      expiresAt: null,
      createdById: superAdmin.id,
    },
    update: {
      title: "Tautan Survei Umum (Non-Kontrak)",
      type: QrLinkType.GENERAL,
      categoryMode: QrCategoryMode.OPEN,
      expiryPreset: "never",
    },
  });

  return {
    roles: SYSTEM_ROLES.length,
    permissions: PERMISSION_CATALOG.length,
    rolePermissions: seededRolePermissionCount,
    superAdminEmail: superAdmin.email,
    activeSuperAdminCount,
    systemSettings: defaultSettings.length,
    projects: DEMO_PROJECTS.length,
    personnel: DEMO_PERSONNEL.length,
    generalQrShortCode,
  };
}

async function main(): Promise<void> {
  const client = new PrismaClient();
  try {
    const summary = await seedDatabase(client);
    console.info(
      `[kawan-lrs:seed] Idempotent seed selesai (TZ=${SYSTEM_TIMEZONE}): ` +
        `${summary.roles} roles, ${summary.permissions} permissions, ` +
        `${summary.rolePermissions} role_permissions, ` +
        `${summary.activeSuperAdminCount} active Super Admin (${summary.superAdminEmail}), ` +
        `${summary.systemSettings} system_settings, ${summary.projects} projects, ` +
        `${summary.personnel} personnel, QR default "${summary.generalQrShortCode}".`,
    );
  } finally {
    await client.$disconnect();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main().catch((error: unknown) => {
    console.error("[kawan-lrs:seed] Failed:", error);
    process.exitCode = 1;
  });
}
