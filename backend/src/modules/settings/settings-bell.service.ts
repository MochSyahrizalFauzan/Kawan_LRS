import type {
  BellNotificationItem,
  BellNotificationsResponse,
  MarkNotificationsReadInput,
  PermissionKey,
} from "@kawan-lrs/shared";
import type { ComplaintsService } from "../complaints/complaints.service.js";
import type { SurveysService } from "../surveys/surveys.service.js";

/**
 * Lonceng Notifikasi Dashboard (cadangan SMTP berbasis RBAC) yang menggabungkan
 * notifikasi survei baru/skor rendah dan keluhan baru/SLA breached.
 */
export class SettingsBellService {
  constructor(
    private readonly surveysService: SurveysService,
    private readonly complaintsService: ComplaintsService,
  ) {}

  async getBellNotifications(
    permissions: ReadonlySet<PermissionKey>,
  ): Promise<BellNotificationsResponse> {
    const canSeeSurveys =
      permissions.has("notifications.survey.receive") || permissions.has("survey.view");
    const canSeeComplaints =
      permissions.has("notifications.complaint.receive") || permissions.has("complaint.view");
    const canOpenSurveys =
      permissions.has("survey.view") || permissions.has("survey.progress.view");
    const canOpenComplaints = permissions.has("complaint.view");

    const [surveyData, complaintData] = await Promise.all([
      canSeeSurveys
        ? this.surveysService.listUnreadSurveyNotifications(15)
        : Promise.resolve({ unreadCount: 0, items: [] }),
      canSeeComplaints
        ? this.complaintsService.listUnreadComplaintNotifications(15)
        : Promise.resolve({ unreadCount: 0, items: [] }),
    ]);

    const combined: { sortMs: number; item: BellNotificationItem }[] = [];

    for (const s of surveyData.items) {
      combined.push({
        sortMs: s.submittedAt.getTime(),
        item: {
          id: s.id,
          type: "SURVEY",
          severity: s.hasLowScore ? "WARNING" : "INFO",
          referenceNo: s.referenceNo,
          title: s.hasLowScore
            ? `Alert Skor < 4 · Survei Kat ${s.category}`
            : `Survei Baru · Kategori ${s.category}`,
          subtitle: `${s.clientName} — ${s.projectName}`,
          targetPath: canOpenSurveys ? "/admin/surveys" : null,
          createdAtWib: s.submittedAtWib,
        },
      });
    }

    for (const c of complaintData.items) {
      combined.push({
        sortMs: c.submittedAt.getTime(),
        item: {
          id: c.id,
          type: "COMPLAINT",
          severity: c.isBreached || c.urgency === "KRITIS" ? "CRITICAL" : "WARNING",
          referenceNo: c.ticketNo,
          title: c.isBreached ? `SLA Breached · ${c.title}` : `Keluhan Baru · ${c.title}`,
          subtitle: `${c.projectName} (${c.complaintType === "NON_TEKNIS" ? "Non-Teknis" : "Teknis"})`,
          targetPath: canOpenComplaints ? "/admin/complaints" : null,
          createdAtWib: c.submittedAtWib,
        },
      });
    }

    combined.sort((a, b) => b.sortMs - a.sortMs);

    return {
      unreadCount: surveyData.unreadCount + complaintData.unreadCount,
      unreadSurveyCount: surveyData.unreadCount,
      unreadComplaintCount: complaintData.unreadCount,
      items: combined.slice(0, 20).map((entry) => entry.item),
    };
  }

  async markBellNotificationsRead(
    input: MarkNotificationsReadInput,
    permissions: ReadonlySet<PermissionKey>,
  ): Promise<{ updatedCount: number }> {
    const canSeeSurveys =
      permissions.has("notifications.survey.receive") || permissions.has("survey.view");
    const canSeeComplaints =
      permissions.has("notifications.complaint.receive") || permissions.has("complaint.view");

    let updatedCount = 0;

    if (input.scope === "ITEM") {
      if (input.itemType === "SURVEY" && canSeeSurveys) {
        updatedCount += await this.surveysService.markSurveysAsRead(input.itemId);
      } else if (input.itemType === "COMPLAINT" && canSeeComplaints) {
        updatedCount += await this.complaintsService.markComplaintsAsRead(input.itemId);
      }
      return { updatedCount };
    }

    if ((input.scope === "ALL" || input.scope === "SURVEY") && canSeeSurveys) {
      updatedCount += await this.surveysService.markSurveysAsRead();
    }
    if ((input.scope === "ALL" || input.scope === "COMPLAINT") && canSeeComplaints) {
      updatedCount += await this.complaintsService.markComplaintsAsRead();
    }

    return { updatedCount };
  }
}
