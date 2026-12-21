import { Router } from "express";
import { requireAuth, requirePermission } from "../../core/auth-security/index.js";
import { parseOptionalMultipart } from "../../core/http/multipart.js";
import { SurveysController } from "./surveys.controller.js";

const MAX_SURVEY_IMPORT_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Router MOD-03 Data Survei, Progres Proyek, Edit Metadata, Audit Hard-Lock & Import Excel (`/api/surveys/*`).
 */
export function createSurveysRouter(
  controller: SurveysController = new SurveysController(),
): Router {
  const router = Router();

  // Seluruh endpoint memerlukan sesi terautentikasi (401 jika tidak login)
  router.use(requireAuth());

  router.get("/_status", controller.getStatus);

  // Rute spesifik sebelum `/:id`
  router.get(
    "/project-progress",
    requirePermission(["survey.progress.view", "survey.view", "dashboard.view"], "any"),
    controller.getProjectProgress,
  );

  // Pipeline Import Excel Survei & Rollback Terisolasi (`IMP-SRV-*`)
  router.get(
    "/import/template",
    requirePermission("survey.import"),
    controller.downloadImportTemplate,
  );
  router.post(
    "/import/preview",
    requirePermission("survey.import"),
    parseOptionalMultipart(MAX_SURVEY_IMPORT_BYTES),
    controller.previewImport,
  );
  router.post(
    "/import/commit",
    requirePermission("survey.import"),
    controller.commitImport,
  );
  router.get(
    "/import/batches",
    requirePermission("survey.import"),
    controller.listImportBatches,
  );
  router.post(
    "/import/batches/:id/rollback",
    requirePermission("survey.import"),
    controller.rollbackImportBatch,
  );

  // Daftar & Detail Responden Survei
  router.get("/", requirePermission("survey.view"), controller.listSurveys);
  router.get("/:id", requirePermission("survey.view"), controller.getSurveyDetail);
  router.patch(
    "/:id/metadata",
    requirePermission("survey.metadata.update"),
    controller.updateMetadata,
  );

  // Audit Hard-Lock: selalu tolak DELETE (setelah requireAuth -> 401 untuk anonim, 403 untuk semua user)
  router.delete("/:id", controller.rejectDeleteHardLock);

  return router;
}
