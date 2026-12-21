import type {
  CreatePersonnelInput,
  CreateProjectInput,
  ListPersonnelQuery,
  ListProjectsQuery,
  PersonnelListItem,
  PersonnelListResponse,
  ProjectListItem,
  ProjectListResponse,
  PublicProjectOption,
  UpdatePersonnelInput,
  UpdateProjectInput,
} from "@kawan-lrs/shared";
import { Prisma, type PrismaClient } from "@prisma/client";
import { getWibTimestampParts, writeAuditLog } from "../../core/auth-security/index.js";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import { MasterDataRepository } from "./master-data.repository.js";

export class MasterDataError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "MasterDataError";
    this.status = status;
    this.code = code;
  }
}

export interface MasterDataActorContext {
  readonly userId: string | null;
  readonly fullName: string;
  readonly email: string | null;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
}

function toProjectDto(
  row: NonNullable<Awaited<ReturnType<MasterDataRepository["findProjectById"]>>>,
): ProjectListItem {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    clientName: row.clientName,
    contractNumber: row.contractNumber,
    targetRespondentCount: row.targetRespondentCount,
    status: row.status,
    source: row.source,
    surveyCount: row._count.surveyResponses,
    complaintCount: row._count.complaints,
    activeQrCount: row.qrLinks.length,
    createdAt: getWibTimestampParts(row.createdAt).isoWib,
    updatedAt: getWibTimestampParts(row.updatedAt).isoWib,
  };
}

function toPersonnelDto(
  row: NonNullable<Awaited<ReturnType<MasterDataRepository["findPersonnelById"]>>>,
): PersonnelListItem {
  return {
    id: row.id,
    employeeCode: row.employeeCode,
    name: row.name,
    division: row.division,
    whatsapp: row.whatsapp,
    email: row.email,
    isActive: row.isActive,
    surveyCount: row._count.surveyResponses,
    qrLinkCount: row._count.qrLinks,
    createdAt: getWibTimestampParts(row.createdAt).isoWib,
    updatedAt: getWibTimestampParts(row.updatedAt).isoWib,
  };
}

function projectAuditSnapshot(item: ProjectListItem): Prisma.InputJsonObject {
  return {
    id: item.id,
    code: item.code,
    name: item.name,
    clientName: item.clientName,
    contractNumber: item.contractNumber,
    targetRespondentCount: item.targetRespondentCount,
    status: item.status,
  };
}

function personnelAuditSnapshot(item: PersonnelListItem): Prisma.InputJsonObject {
  return {
    id: item.id,
    employeeCode: item.employeeCode,
    name: item.name,
    division: item.division,
    whatsapp: item.whatsapp,
    email: item.email,
    isActive: item.isActive,
  };
}

/**
 * MOD-06 Service — Master Proyek dan Personel Pendamping.
 * Lapisan logika bisnis, validasi duplikat, proteksi Audit Hard-Lock (`409 PROJECT_HAS_SURVEYS`),
 * Audit Trail WIB, serta interface bersih bagi modul lain (`MOD-05` `qr-links`).
 */
export class MasterDataService {
  constructor(
    private readonly repository: MasterDataRepository = new MasterDataRepository(),
    private readonly db: PrismaClient = defaultPrisma,
  ) {}

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return {
      moduleCode: this.repository.moduleCode,
      status: "active",
    };
  }

  // ===========================================================================
  // SERVICE-TO-SERVICE METHODS (Dipakai MOD-05 `qr-links` dsb.)
  // ===========================================================================

  async getProjectById(id: string): Promise<ProjectListItem | null> {
    const row = await this.repository.findProjectById(id);
    return row ? toProjectDto(row) : null;
  }

  async getPersonnelById(id: string): Promise<PersonnelListItem | null> {
    const row = await this.repository.findPersonnelById(id);
    return row ? toPersonnelDto(row) : null;
  }

  /**
   * Daftar proyek ACTIVE ringan untuk dropdown Portal Publik (`MOD-01`).
   */
  async listActiveProjectsForPublic(): Promise<PublicProjectOption[]> {
    const { items } = await this.repository.listProjects({
      activeOnly: true,
      page: 1,
      pageSize: 200,
    });
    return items.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      clientName: p.clientName,
    }));
  }

  // ===========================================================================
  // MASTER PROYEK
  // ===========================================================================

  async listProjects(query: ListProjectsQuery): Promise<ProjectListResponse> {
    const { total, items } = await this.repository.listProjects({
      search: query.search,
      status: query.status,
      activeOnly: query.activeOnly,
      page: query.page,
      pageSize: query.pageSize,
    });

    return {
      items: items.map(toProjectDto),
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async createProject(
    input: CreateProjectInput,
    actor: MasterDataActorContext,
  ): Promise<ProjectListItem> {
    const normalizedCode = input.code.trim().toUpperCase();
    const existing = await this.repository.findProjectByCode(normalizedCode);
    if (existing) {
      throw new MasterDataError(
        409,
        "PROJECT_CODE_EXISTS",
        `Kode proyek "${normalizedCode}" sudah terdaftar pada Master Proyek.`,
      );
    }

    const created = await this.repository.createProject({
      code: normalizedCode,
      name: input.name.trim(),
      clientName: input.clientName.trim(),
      contractNumber: input.contractNumber ?? normalizedCode,
      targetRespondentCount: input.targetRespondentCount,
      status: input.status,
      source: "manual",
    });

    const dto = toProjectDto(created);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "PROJECT_PERSONNEL",
        action: "PROJECT_CREATE",
        targetType: "Project",
        targetId: dto.id,
        targetRef: dto.code,
        beforePayload: null,
        afterPayload: projectAuditSnapshot(dto),
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return dto;
  }

  async updateProject(
    id: string,
    input: UpdateProjectInput,
    actor: MasterDataActorContext,
  ): Promise<ProjectListItem> {
    const existingRow = await this.repository.findProjectById(id);
    if (!existingRow) {
      throw new MasterDataError(404, "PROJECT_NOT_FOUND", "Data proyek tidak ditemukan.");
    }
    const beforeDto = toProjectDto(existingRow);

    let nextCode: string | undefined;
    if (input.code !== undefined) {
      nextCode = input.code.trim().toUpperCase();
      if (nextCode !== existingRow.code) {
        const conflict = await this.repository.findProjectByCode(nextCode);
        if (conflict && conflict.id !== id) {
          throw new MasterDataError(
            409,
            "PROJECT_CODE_EXISTS",
            `Kode proyek "${nextCode}" sudah digunakan oleh proyek lain.`,
          );
        }
      }
    }

    const updated = await this.repository.updateProject(id, {
      ...(nextCode !== undefined ? { code: nextCode } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.clientName !== undefined ? { clientName: input.clientName.trim() } : {}),
      ...(input.contractNumber !== undefined ? { contractNumber: input.contractNumber } : {}),
      ...(input.targetRespondentCount !== undefined
        ? { targetRespondentCount: input.targetRespondentCount }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    });

    const afterDto = toProjectDto(updated);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "PROJECT_PERSONNEL",
        action: "PROJECT_UPDATE",
        targetType: "Project",
        targetId: afterDto.id,
        targetRef: afterDto.code,
        beforePayload: projectAuditSnapshot(beforeDto),
        afterPayload: projectAuditSnapshot(afterDto),
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return afterDto;
  }

  async deleteProject(id: string, actor: MasterDataActorContext): Promise<{ deletedId: string }> {
    const existingRow = await this.repository.findProjectById(id);
    if (!existingRow) {
      throw new MasterDataError(404, "PROJECT_NOT_FOUND", "Data proyek tidak ditemukan.");
    }
    const beforeDto = toProjectDto(existingRow);

    // Integritas Audit Hard-Lock: proyek yang sudah memiliki survei / keluhan tidak boleh dihapus
    const counts = await this.repository.getProjectDependencyCounts(id);
    if (counts.surveyCount > 0) {
      throw new MasterDataError(
        409,
        "PROJECT_HAS_SURVEYS",
        `Proyek "${beforeDto.name}" tidak dapat dihapus karena sudah memiliki ${counts.surveyCount} respons survei (Audit Hard-Lock). Ubah status proyek menjadi Selesai (COMPLETED) atau Diarsipkan (ARCHIVED).`,
      );
    }
    if (counts.complaintCount > 0) {
      throw new MasterDataError(
        409,
        "PROJECT_HAS_COMPLAINTS",
        `Proyek "${beforeDto.name}" tidak dapat dihapus karena masih terhubung dengan ${counts.complaintCount} tiket keluhan. Ubah status proyek menjadi Selesai (COMPLETED) atau Diarsipkan (ARCHIVED).`,
      );
    }

    try {
      await this.repository.deleteProject(id);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new MasterDataError(
          409,
          "PROJECT_HAS_SURVEYS",
          "Proyek tidak dapat dihapus karena masih memiliki data terkait (Audit Hard-Lock). Silakan arsipkan proyek saja.",
        );
      }
      throw error;
    }

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "PROJECT_PERSONNEL",
        action: "PROJECT_DELETE",
        targetType: "Project",
        targetId: beforeDto.id,
        targetRef: beforeDto.code,
        beforePayload: projectAuditSnapshot(beforeDto),
        afterPayload: null,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return { deletedId: id };
  }

  // ===========================================================================
  // MASTER PERSONEL PENDAMPING
  // ===========================================================================

  async listPersonnel(query: ListPersonnelQuery): Promise<PersonnelListResponse> {
    const { total, items } = await this.repository.listPersonnel({
      search: query.search,
      isActive: query.isActive,
      activeOnly: query.activeOnly,
      page: query.page,
      pageSize: query.pageSize,
    });

    return {
      items: items.map(toPersonnelDto),
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async createPersonnel(
    input: CreatePersonnelInput,
    actor: MasterDataActorContext,
  ): Promise<PersonnelListItem> {
    const normalizedEmpCode = input.employeeCode ? input.employeeCode.trim().toUpperCase() : null;
    const normalizedEmail = input.email ? input.email.trim().toLowerCase() : null;

    if (normalizedEmpCode) {
      const dupEmp = await this.repository.findPersonnelByEmployeeCode(normalizedEmpCode);
      if (dupEmp) {
        throw new MasterDataError(
          409,
          "EMPLOYEE_CODE_EXISTS",
          `Kode personel "${normalizedEmpCode}" sudah terdaftar.`,
        );
      }
    }

    if (normalizedEmail) {
      const dupEmail = await this.repository.findPersonnelByEmail(normalizedEmail);
      if (dupEmail) {
        throw new MasterDataError(
          409,
          "PERSONNEL_EMAIL_EXISTS",
          `Email personel "${normalizedEmail}" sudah terdaftar.`,
        );
      }
    }

    const created = await this.repository.createPersonnel({
      employeeCode: normalizedEmpCode,
      name: input.name.trim(),
      division: input.division.trim(),
      whatsapp: input.whatsapp,
      email: normalizedEmail,
      isActive: input.isActive,
    });

    const dto = toPersonnelDto(created);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "PROJECT_PERSONNEL",
        action: "PERSONNEL_CREATE",
        targetType: "Personnel",
        targetId: dto.id,
        targetRef: dto.employeeCode ?? dto.email ?? dto.name,
        beforePayload: null,
        afterPayload: personnelAuditSnapshot(dto),
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return dto;
  }

  async updatePersonnel(
    id: string,
    input: UpdatePersonnelInput,
    actor: MasterDataActorContext,
  ): Promise<PersonnelListItem> {
    const existingRow = await this.repository.findPersonnelById(id);
    if (!existingRow) {
      throw new MasterDataError(404, "PERSONNEL_NOT_FOUND", "Data personel tidak ditemukan.");
    }
    const beforeDto = toPersonnelDto(existingRow);

    let nextEmpCode: string | null | undefined = undefined;
    if (input.employeeCode !== undefined) {
      nextEmpCode = input.employeeCode ? input.employeeCode.trim().toUpperCase() : null;
      if (nextEmpCode && nextEmpCode !== existingRow.employeeCode) {
        const dup = await this.repository.findPersonnelByEmployeeCode(nextEmpCode);
        if (dup && dup.id !== id) {
          throw new MasterDataError(
            409,
            "EMPLOYEE_CODE_EXISTS",
            `Kode personel "${nextEmpCode}" sudah digunakan oleh personel lain.`,
          );
        }
      }
    }

    let nextEmail: string | null | undefined = undefined;
    if (input.email !== undefined) {
      nextEmail = input.email ? input.email.trim().toLowerCase() : null;
      if (nextEmail && nextEmail !== existingRow.email) {
        const dup = await this.repository.findPersonnelByEmail(nextEmail);
        if (dup && dup.id !== id) {
          throw new MasterDataError(
            409,
            "PERSONNEL_EMAIL_EXISTS",
            `Email personel "${nextEmail}" sudah digunakan oleh personel lain.`,
          );
        }
      }
    }

    const updated = await this.repository.updatePersonnel(id, {
      ...(nextEmpCode !== undefined ? { employeeCode: nextEmpCode } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.division !== undefined ? { division: input.division.trim() } : {}),
      ...(input.whatsapp !== undefined ? { whatsapp: input.whatsapp } : {}),
      ...(nextEmail !== undefined ? { email: nextEmail } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    });

    const afterDto = toPersonnelDto(updated);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "PROJECT_PERSONNEL",
        action: "PERSONNEL_UPDATE",
        targetType: "Personnel",
        targetId: afterDto.id,
        targetRef: afterDto.employeeCode ?? afterDto.email ?? afterDto.name,
        beforePayload: personnelAuditSnapshot(beforeDto),
        afterPayload: personnelAuditSnapshot(afterDto),
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return afterDto;
  }

  async deletePersonnel(id: string, actor: MasterDataActorContext): Promise<{ deletedId: string }> {
    const existingRow = await this.repository.findPersonnelById(id);
    if (!existingRow) {
      throw new MasterDataError(404, "PERSONNEL_NOT_FOUND", "Data personel tidak ditemukan.");
    }
    const beforeDto = toPersonnelDto(existingRow);

    await this.repository.deletePersonnel(id);

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "PROJECT_PERSONNEL",
        action: "PERSONNEL_DELETE",
        targetType: "Personnel",
        targetId: beforeDto.id,
        targetRef: beforeDto.employeeCode ?? beforeDto.email ?? beforeDto.name,
        beforePayload: personnelAuditSnapshot(beforeDto),
        afterPayload: null,
        ipAddress: actor.ipAddress,
        userAgent: actor.userAgent,
      },
      this.db,
    );

    return { deletedId: id };
  }
}
