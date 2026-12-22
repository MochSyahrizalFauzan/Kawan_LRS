import type {
  CreatePersonnelInput,
  ListPersonnelQuery,
  PersonnelListItem,
  PersonnelListResponse,
  UpdatePersonnelInput,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import { writeAuditLog } from "../../core/auth-security/index.js";
import {
  MasterDataError,
  personnelAuditSnapshot,
  toPersonnelDto,
  type MasterDataActorContext,
} from "./master-data-helpers.js";
import type { MasterDataRepository } from "./master-data.repository.js";

export class PersonnelService {
  constructor(
    private readonly repository: MasterDataRepository,
    private readonly db: PrismaClient,
  ) {}

  async getPersonnelById(id: string): Promise<PersonnelListItem | null> {
    const row = await this.repository.findPersonnelById(id);
    return row ? toPersonnelDto(row) : null;
  }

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

  private async resolveUniquePersonnelUpdates(
    id: string,
    existing: { readonly employeeCode: string | null; readonly email: string | null },
    input: UpdatePersonnelInput,
  ): Promise<{
    readonly nextEmpCode: string | null | undefined;
    readonly nextEmail: string | null | undefined;
  }> {
    let nextEmpCode: string | null | undefined = undefined;
    if (input.employeeCode !== undefined) {
      nextEmpCode = input.employeeCode ? input.employeeCode.trim().toUpperCase() : null;
      if (nextEmpCode && nextEmpCode !== existing.employeeCode) {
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
      if (nextEmail && nextEmail !== existing.email) {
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

    return { nextEmpCode, nextEmail };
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
    const { nextEmpCode, nextEmail } = await this.resolveUniquePersonnelUpdates(id, existingRow, input);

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
