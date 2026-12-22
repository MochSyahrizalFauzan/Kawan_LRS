import type {
  CreateProjectInput,
  ListProjectsQuery,
  ProjectListItem,
  ProjectListResponse,
  PublicProjectOption,
  UpdateProjectInput,
} from "@kawan-lrs/shared";
import { Prisma, type PrismaClient } from "@prisma/client";
import { writeAuditLog } from "../../core/auth-security/index.js";
import {
  MasterDataError,
  projectAuditSnapshot,
  toProjectDto,
  type MasterDataActorContext,
} from "./master-data-helpers.js";
import type { MasterDataRepository } from "./master-data.repository.js";

export class ProjectsService {
  constructor(
    private readonly repository: MasterDataRepository,
    private readonly db: PrismaClient,
  ) {}

  async getProjectById(id: string): Promise<ProjectListItem | null> {
    const row = await this.repository.findProjectById(id);
    return row ? toProjectDto(row) : null;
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
}
