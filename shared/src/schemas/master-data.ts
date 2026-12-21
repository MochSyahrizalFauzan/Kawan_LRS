import { z } from "zod";

export const PROJECT_STATUS_VALUES = ["ACTIVE", "COMPLETED", "ARCHIVED"] as const;
export const ProjectStatusSchema = z.enum(PROJECT_STATUS_VALUES);
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

const OptionalTrimmedString = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

const OptionalBooleanQuerySchema = z
  .enum(["", "true", "false"])
  .optional()
  .transform((v) => (v === "true" ? true : v === "false" ? false : undefined));

// =============================================================================
// MASTER PROYEK (`projects`)
// =============================================================================

export const ListProjectsQuerySchema = z.object({
  search: z.string().trim().max(150).optional(),
  status: z.union([ProjectStatusSchema, z.literal("")]).optional().transform((v) => (v ? v : undefined)),
  activeOnly: OptionalBooleanQuerySchema,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});
export type ListProjectsQuery = z.infer<typeof ListProjectsQuerySchema>;

export const CreateProjectSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Kode proyek minimal 2 karakter.")
    .max(64, "Kode proyek maksimal 64 karakter.")
    .regex(/^[A-Za-z0-9._/-]+$/, "Kode proyek hanya boleh berisi huruf, angka, titik, garis miring, atau strip."),
  name: z
    .string()
    .trim()
    .min(2, "Nama proyek minimal 2 karakter.")
    .max(191, "Nama proyek maksimal 191 karakter."),
  clientName: z
    .string()
    .trim()
    .min(2, "Nama instansi klien minimal 2 karakter.")
    .max(191, "Nama instansi klien maksimal 191 karakter."),
  contractNumber: OptionalTrimmedString(100),
  targetRespondentCount: z.coerce
    .number()
    .int()
    .min(1, "Target responden minimal 1.")
    .max(1000, "Target responden maksimal 1000.")
    .default(6),
  status: ProjectStatusSchema.default("ACTIVE"),
});
export type CreateProjectInput = z.infer<typeof CreateProjectSchema>;

const PatchOptionalTrimmedString = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null));

export const UpdateProjectSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2, "Kode proyek minimal 2 karakter.")
      .max(64, "Kode proyek maksimal 64 karakter.")
      .regex(/^[A-Za-z0-9._/-]+$/, "Kode proyek hanya boleh berisi huruf, angka, titik, garis miring, atau strip.")
      .optional(),
    name: z.string().trim().min(2).max(191).optional(),
    clientName: z.string().trim().min(2).max(191).optional(),
    contractNumber: PatchOptionalTrimmedString(100),
    targetRespondentCount: z.coerce.number().int().min(1).max(1000).optional(),
    status: ProjectStatusSchema.optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "Minimal satu field proyek harus diperbarui.",
  });
export type UpdateProjectInput = z.infer<typeof UpdateProjectSchema>;

export interface ProjectListItem {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly contractNumber: string | null;
  readonly targetRespondentCount: number;
  readonly status: ProjectStatus;
  readonly source: string;
  readonly surveyCount: number;
  readonly complaintCount: number;
  readonly activeQrCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectListResponse {
  readonly items: readonly ProjectListItem[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
}

// =============================================================================
// MASTER PERSONEL PENDAMPING (`personnel`)
// =============================================================================

export const ListPersonnelQuerySchema = z.object({
  search: z.string().trim().max(150).optional(),
  isActive: OptionalBooleanQuerySchema,
  activeOnly: OptionalBooleanQuerySchema,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});
export type ListPersonnelQuery = z.infer<typeof ListPersonnelQuerySchema>;

const OptionalEmailSchema = z
  .string()
  .trim()
  .max(191)
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v.toLowerCase() : null))
  .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: "Format email personel tidak valid.",
  });

const OptionalWhatsappSchema = z
  .string()
  .trim()
  .max(32)
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null))
  .refine((v) => v === null || /^[0-9+\-\s()]{7,32}$/.test(v), {
    message: "Format nomor WhatsApp tidak valid.",
  });

export const CreatePersonnelSchema = z.object({
  employeeCode: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  name: z
    .string()
    .trim()
    .min(2, "Nama personel minimal 2 karakter.")
    .max(150, "Nama personel maksimal 150 karakter."),
  division: z
    .string()
    .trim()
    .min(2, "Divisi/unit kerja minimal 2 karakter.")
    .max(150, "Divisi/unit kerja maksimal 150 karakter."),
  whatsapp: OptionalWhatsappSchema,
  email: OptionalEmailSchema,
  isActive: z.boolean().default(true),
});
export type CreatePersonnelInput = z.infer<typeof CreatePersonnelSchema>;

const PatchOptionalEmailSchema = z
  .string()
  .trim()
  .max(191)
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v.toLowerCase() : null))
  .refine((v) => v === undefined || v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
    message: "Format email personel tidak valid.",
  });

const PatchOptionalWhatsappSchema = z
  .string()
  .trim()
  .max(32)
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null))
  .refine((v) => v === undefined || v === null || /^[0-9+\-\s()]{7,32}$/.test(v), {
    message: "Format nomor WhatsApp tidak valid.",
  });

export const UpdatePersonnelSchema = z
  .object({
    employeeCode: z
      .string()
      .trim()
      .max(64)
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
    name: z.string().trim().min(2).max(150).optional(),
    division: z.string().trim().min(2).max(150).optional(),
    whatsapp: PatchOptionalWhatsappSchema,
    email: PatchOptionalEmailSchema,
    isActive: z.boolean().optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "Minimal satu field personel harus diperbarui.",
  });
export type UpdatePersonnelInput = z.infer<typeof UpdatePersonnelSchema>;

export interface PersonnelListItem {
  readonly id: string;
  readonly employeeCode: string | null;
  readonly name: string;
  readonly division: string;
  readonly whatsapp: string | null;
  readonly email: string | null;
  readonly isActive: boolean;
  readonly surveyCount: number;
  readonly qrLinkCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PersonnelListResponse {
  readonly items: readonly PersonnelListItem[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
}
