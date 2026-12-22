import type {
  AuditLogExportFormat,
  AuditLogListItem,
  AuditLogQuery,
  PaginatedResult,
} from "@kawan-lrs/shared";
import {
  getWibTimestampParts,
  writeAuditLog,
  type ResolvedUserAccess,
} from "../../../core/auth-security/index.js";
import { exportAuditLogsToCsv, exportAuditLogsToXlsx } from "../../../core/excel-report/index.js";
import type { RbacAuditRepository } from "../rbac-audit.repository.js";
import { parseWibDayBound, type RequestMeta } from "./rbac-audit.helpers.js";

export class RbacAuditLogsService {
  constructor(private readonly repository: RbacAuditRepository) {}

  async listAuditLogs(query: AuditLogQuery): Promise<PaginatedResult<AuditLogListItem>> {
    const where = this.repository.buildAuditLogWhere({
      module: query.module,
      action: query.action,
      actor: query.actor,
      search: query.search,
      dateFrom: query.dateFrom ? parseWibDayBound(query.dateFrom, false) : undefined,
      dateTo: query.dateTo ? parseWibDayBound(query.dateTo, true) : undefined,
    });

    const skip = (query.page - 1) * query.pageSize;
    const { items, total } = await this.repository.listAuditLogs({
      where,
      skip,
      take: query.pageSize,
    });

    return {
      items: items.map((row) => ({
        id: row.id,
        actorUserId: row.actorUserId,
        actorName: row.actorName,
        actorEmail: row.actorEmail,
        module: row.module,
        action: row.action,
        targetType: row.targetType,
        targetId: row.targetId,
        targetRef: row.targetRef,
        reason: row.reason,
        beforePayload: row.beforePayload,
        afterPayload: row.afterPayload,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        createdAt: row.createdAt.toISOString(),
        timestampWib: getWibTimestampParts(row.createdAt).isoWib,
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  }

  async exportAuditLogs(
    query: AuditLogQuery,
    format: AuditLogExportFormat,
    actor: ResolvedUserAccess,
    meta: RequestMeta = {},
  ): Promise<{ buffer: Buffer; contentType: string; fileName: string; rowCount: number }> {
    const where = this.repository.buildAuditLogWhere({
      module: query.module,
      action: query.action,
      actor: query.actor,
      search: query.search,
      dateFrom: query.dateFrom ? parseWibDayBound(query.dateFrom, false) : undefined,
      dateTo: query.dateTo ? parseWibDayBound(query.dateTo, true) : undefined,
    });

    const rows = await this.repository.listAuditLogsForExport(where);
    const wib = getWibTimestampParts(new Date());
    const pad = (n: number) => String(n).padStart(2, "0");
    const stamp = `${wib.year}${pad(wib.month)}${pad(wib.day)}-${pad(wib.hours)}${pad(wib.minutes)}`;

    let buffer: Buffer;
    let contentType: string;
    let fileName: string;

    if (format === "xlsx") {
      buffer = await exportAuditLogsToXlsx(rows);
      contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      fileName = `KAWAN_LRS_Audit_Trail_${stamp}.xlsx`;
    } else {
      const csv = exportAuditLogsToCsv(rows);
      buffer = Buffer.from(csv, "utf8");
      contentType = "text/csv; charset=utf-8";
      fileName = `KAWAN_LRS_Audit_Trail_${stamp}.csv`;
    }

    await writeAuditLog(
      {
        actorUserId: actor.userId,
        actorName: actor.fullName,
        actorEmail: actor.email,
        module: "EXPORT",
        action: `EXPORT_AUDIT_LOGS_${format.toUpperCase()}`,
        targetType: "AuditLog",
        targetRef: fileName,
        reason: `Ekspor ${rows.length} entri Audit Trail (${format.toUpperCase()}).`,
        afterPayload: {
          format,
          rowCount: rows.length,
          moduleFilter: query.module ?? null,
          dateFrom: query.dateFrom ?? null,
          dateTo: query.dateTo ?? null,
        },
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
      this.repository.prismaClient,
    );

    return {
      buffer,
      contentType,
      fileName,
      rowCount: rows.length,
    };
  }
}
