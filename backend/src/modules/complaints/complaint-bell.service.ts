import type { ComplaintsRepository } from "./complaints.repository.js";
import { formatWibDateTime } from "./complaint-sla.js";

/**
 * Helper lintas modul (read-only & mark-as-read) untuk Lonceng Notifikasi Dashboard (`MOD-07`).
 */
export class ComplaintBellService {
  constructor(private readonly repository: ComplaintsRepository) {}

  async listUnreadComplaintNotifications(limit: number = 15) {
    const now = new Date();
    const { unreadCount, rows } = await this.repository.listUnreadForBell(limit);
    return {
      unreadCount,
      items: rows.map((row) => ({
        id: row.id,
        ticketNo: row.ticketNo,
        title: row.title,
        projectName: row.projectNameSnapshot,
        complaintType: row.complaintType,
        urgency: row.urgency,
        status: row.status,
        isBreached:
          (row.status === "OPEN" || row.status === "IN_PROGRESS") &&
          row.slaDueAt.getTime() < now.getTime(),
        submittedAt: row.submittedAt,
        submittedAtWib: formatWibDateTime(row.submittedAt),
      })),
    };
  }

  async markComplaintsAsRead(complaintId?: string): Promise<number> {
    return this.repository.markAsRead(complaintId);
  }
}
