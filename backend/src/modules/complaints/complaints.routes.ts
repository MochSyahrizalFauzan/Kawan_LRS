import { Router } from "express";
import { requireAuth, requirePermission } from "../../core/auth-security/index.js";
import { parseOptionalMultipart } from "../../core/http/multipart.js";
import { ComplaintsController } from "./complaints.controller.js";

const MAX_COMPLAINT_IMPORT_BYTES = 15 * 1024 * 1024;
const MAX_MANUAL_COMPLAINT_BYTES = 18 * 1024 * 1024;

/**
 * MOD-04 Routes (`/api/complaints/*`):
 * - `GET /` (`complaint.view`) — Daftar Tabel & Ringkasan Kanban SLA 48 Jam
 * - `GET /export` (`complaint.export`) — Ekspor `.xlsx` / `.csv` (tolak `404` bila kosong)
 * - `GET /import/template` (`complaint.import`) — Template bersih `.xlsx` Keluhan
 * - `POST /import/preview` (`complaint.import`) — Pratinjau + Penyesuaian Otomatis + token 15 menit
 * - `POST /import/commit` (`complaint.import`) — Commit batch `IMP-KLH-*` (`APPEND` / `REPLACE`)
 * - `GET /import/batches` (`complaint.import`) — Riwayat batch impor khusus keluhan
 * - `POST /import/batches/:id/rollback` (`complaint.import`) — Rollback 1-Klik terisolasi
 * - `POST /` (`complaint.create`) — Input keluhan non-portal (JSON / multipart lampiran maks. 3x5 MB)
 * - `GET /:id` (`complaint.view`) — Detail tiket, RCA/CAPA, timeline & daftar lampiran
 * - `GET /:id/attachments/:attachmentId/download` (`complaint.view`) — Pre-signed URL attachment
 * - `PATCH /:id/workflow` (`complaint.manage`) — Transisi status Kanban & pengisian RCA/CAPA
 * - `DELETE /:id` (`complaint.delete`) — Hapus tiket + bersihkan lampiran S3/RustFS
 */
export function createComplaintsRouter(
  controller: ComplaintsController = new ComplaintsController(),
): Router {
  const router = Router();

  router.get("/", requireAuth(), requirePermission("complaint.view"), controller.listComplaints);
  router.get("/export", requireAuth(), requirePermission("complaint.export"), controller.exportComplaints);

  router.get(
    "/import/template",
    requireAuth(),
    requirePermission("complaint.import"),
    controller.downloadImportTemplate,
  );
  router.post(
    "/import/preview",
    requireAuth(),
    requirePermission("complaint.import"),
    parseOptionalMultipart(MAX_COMPLAINT_IMPORT_BYTES),
    controller.previewImport,
  );
  router.post(
    "/import/commit",
    requireAuth(),
    requirePermission("complaint.import"),
    controller.commitImport,
  );
  router.get(
    "/import/batches",
    requireAuth(),
    requirePermission("complaint.import"),
    controller.listImportBatches,
  );
  router.post(
    "/import/batches/:id/rollback",
    requireAuth(),
    requirePermission("complaint.import"),
    controller.rollbackImportBatch,
  );

  router.post(
    "/",
    requireAuth(),
    requirePermission("complaint.create"),
    parseOptionalMultipart(MAX_MANUAL_COMPLAINT_BYTES),
    controller.createManualComplaint,
  );
  router.get("/:id", requireAuth(), requirePermission("complaint.view"), controller.getComplaintDetail);
  router.get(
    "/:id/attachments/:attachmentId/download",
    requireAuth(),
    requirePermission("complaint.view"),
    controller.getAttachmentDownload,
  );
  router.patch(
    "/:id/workflow",
    requireAuth(),
    requirePermission("complaint.manage"),
    controller.updateComplaintWorkflow,
  );
  router.delete(
    "/:id",
    requireAuth(),
    requirePermission("complaint.delete"),
    controller.deleteComplaint,
  );

  return router;
}
