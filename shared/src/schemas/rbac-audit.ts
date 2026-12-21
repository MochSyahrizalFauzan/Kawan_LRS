import { z } from "zod";
import { PERMISSION_KEYS, type PermissionKey } from "../constants/permissions.js";

const PermissionKeyEnum = z.enum(PERMISSION_KEYS);

const UsernameSchema = z
  .string()
  .trim()
  .min(3, "Username minimal 3 karakter.")
  .max(64, "Username maksimal 64 karakter.")
  .regex(/^[a-zA-Z0-9._-]+$/, "Username hanya boleh berisi huruf, angka, titik, underscore, atau strip.");

const EmailSchema = z.string().trim().toLowerCase().email("Format email tidak valid.").max(191);

const PasswordSchema = z
  .string()
  .min(8, "Kata sandi minimal 8 karakter.")
  .max(128, "Kata sandi maksimal 128 karakter.");

const IsoDateYmdSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.");

export const AUDIT_MODULE_VALUES = [
  "SURVEY",
  "COMPLAINT",
  "PROJECT_PERSONNEL",
  "QR_LINK",
  "SETTINGS",
  "RBAC",
  "EXPORT",
  "SECURITY",
] as const;

export type AuditModuleCode = (typeof AUDIT_MODULE_VALUES)[number];

/**
 * Skema Login Admin — menerima baik `identifier` (email/username) maupun alias `email`.
 */
export const LoginRequestSchema = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      if (obj.identifier === undefined && typeof obj.email === "string") {
        return { ...obj, identifier: obj.email };
      }
    }
    return raw;
  },
  z.object({
    identifier: z
      .string()
      .trim()
      .min(3, "Email atau username wajib diisi.")
      .max(191, "Email atau username terlalu panjang."),
    password: z.string().min(1, "Kata sandi wajib diisi.").max(128),
  }),
);

export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UserListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  roleId: z.string().trim().uuid().optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type UserListQuery = z.infer<typeof UserListQuerySchema>;

export const CreateUserSchema = z.object({
  username: UsernameSchema,
  email: EmailSchema,
  fullName: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(150),
  password: PasswordSchema,
  roleId: z.string().trim().uuid("ID peran tidak valid."),
  unit: z.string().trim().max(150).optional().nullable(),
  phone: z.string().trim().max(32).optional().nullable(),
  isActive: z.boolean().default(true),
});

export type CreateUserInput = z.infer<typeof CreateUserSchema>;

export const UpdateUserSchema = z
  .object({
    username: UsernameSchema.optional(),
    email: EmailSchema.optional(),
    fullName: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(150).optional(),
    roleId: z.string().trim().uuid("ID peran tidak valid.").optional(),
    unit: z.string().trim().max(150).optional().nullable(),
    phone: z.string().trim().max(32).optional().nullable(),
    isActive: z.boolean().optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "Minimal satu field perubahan harus disertakan.",
  });

export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

export const ResetUserPasswordSchema = z.object({
  newPassword: PasswordSchema,
});

export type ResetUserPasswordInput = z.infer<typeof ResetUserPasswordSchema>;

export const CreateRoleSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Kode peran minimal 2 karakter.")
    .max(64, "Kode peran maksimal 64 karakter.")
    .regex(/^[A-Z][A-Z0-9_]*$/, "Kode peran harus diawali huruf besar dan hanya berisi A-Z, 0-9, atau underscore."),
  name: z.string().trim().min(2, "Nama peran minimal 2 karakter.").max(120),
  unit: z.string().trim().max(150).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  isInternal: z.boolean().default(true),
  permissionKeys: z.array(PermissionKeyEnum).default([]),
});

export type CreateRoleInput = z.infer<typeof CreateRoleSchema>;

export const UpdateRoleSchema = z
  .object({
    name: z.string().trim().min(2, "Nama peran minimal 2 karakter.").max(120).optional(),
    unit: z.string().trim().max(150).optional().nullable(),
    description: z.string().trim().max(500).optional().nullable(),
    isInternal: z.boolean().optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "Minimal satu field perubahan harus disertakan.",
  });

export type UpdateRoleInput = z.infer<typeof UpdateRoleSchema>;

export const UpdateRolePermissionsSchema = z.object({
  permissionKeys: z.array(PermissionKeyEnum),
});

export type UpdateRolePermissionsInput = z.infer<typeof UpdateRolePermissionsSchema>;

export const UpsertUserOverrideSchema = z.object({
  permissionKey: PermissionKeyEnum,
  allowed: z.boolean(),
  reason: z.string().trim().max(500).optional().nullable(),
});

export type UpsertUserOverrideInput = z.infer<typeof UpsertUserOverrideSchema>;

export const AuditLogQuerySchema = z.object({
  module: z.enum(AUDIT_MODULE_VALUES).optional(),
  action: z.string().trim().max(100).optional(),
  actor: z.string().trim().max(150).optional(),
  search: z.string().trim().max(150).optional(),
  dateFrom: IsoDateYmdSchema.optional(),
  dateTo: IsoDateYmdSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type AuditLogQuery = z.infer<typeof AuditLogQuerySchema>;

export const AuditLogExportFormatSchema = z.enum(["csv", "xlsx"]).default("csv");
export type AuditLogExportFormat = z.infer<typeof AuditLogExportFormatSchema>;

// =============================================================================
// Shared Response DTO Types (100% pure TypeScript — aman untuk Next.js Client)
// =============================================================================

export interface AuthRoleSummary {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly unit: string | null;
  readonly isSystem: boolean;
  readonly isInternal: boolean;
  readonly isSuperAdmin: boolean;
}

export interface AuthUserProfile {
  readonly id: string;
  readonly username: string;
  readonly email: string;
  readonly fullName: string;
  readonly unit: string | null;
  readonly phone: string | null;
  readonly isActive: boolean;
  readonly isProtected: boolean;
  readonly lastLoginAt: string | null;
  readonly role: AuthRoleSummary;
}

export interface AuthSessionResponse {
  readonly user: AuthUserProfile;
  readonly permissions: readonly PermissionKey[];
}

export interface RbacUserListItem extends AuthUserProfile {
  readonly overrideCount: number;
  readonly createdAt: string;
}

export interface RbacPermissionItem {
  readonly id: string;
  readonly key: PermissionKey;
  readonly moduleCode: string;
  readonly label: string;
  readonly description: string | null;
  readonly isAuditHardLocked: boolean;
}

export interface RbacRoleListItem extends AuthRoleSummary {
  readonly description: string | null;
  readonly userCount: number;
  readonly permissionKeys: readonly PermissionKey[];
  readonly createdAt: string;
}

export interface UserPermissionOverrideItem {
  readonly id: string;
  readonly permissionKey: PermissionKey;
  readonly moduleCode: string;
  readonly label: string;
  readonly allowed: boolean;
  readonly reason: string | null;
  readonly updatedAt: string;
}

export interface UserOverridesResponse {
  readonly user: AuthUserProfile;
  readonly rolePermissions: readonly PermissionKey[];
  readonly overrides: readonly UserPermissionOverrideItem[];
  readonly effectivePermissions: readonly PermissionKey[];
}

export interface AuditLogListItem {
  readonly id: string;
  readonly actorUserId: string | null;
  readonly actorName: string;
  readonly actorEmail: string | null;
  readonly module: string;
  readonly action: string;
  readonly targetType: string | null;
  readonly targetId: string | null;
  readonly targetRef: string | null;
  readonly reason: string | null;
  readonly beforePayload: unknown;
  readonly afterPayload: unknown;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
  readonly createdAt: string;
  readonly timestampWib: string;
}

export interface PaginatedResult<T> {
  readonly items: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
}
