import type { PersonnelListItem, ProjectListItem } from "@kawan-lrs/shared";
import type { Prisma } from "@prisma/client";
import { getWibTimestampParts } from "../../core/auth-security/index.js";
import type { MasterDataRepository } from "./master-data.repository.js";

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

export function toProjectDto(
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

export function toPersonnelDto(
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

export function projectAuditSnapshot(item: ProjectListItem): Prisma.InputJsonObject {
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

export function personnelAuditSnapshot(item: PersonnelListItem): Prisma.InputJsonObject {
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
