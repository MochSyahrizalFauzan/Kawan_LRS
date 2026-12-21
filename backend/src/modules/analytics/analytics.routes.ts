import { Router } from "express";
import { requireAuth, requirePermission } from "../../core/auth-security/index.js";
import { AnalyticsController } from "./analytics.controller.js";

/**
 * Router MOD-02 Analitik & Dashboard Eksekutif (`/api/analytics/*`).
 */
export function createAnalyticsRouter(
  controller: AnalyticsController = new AnalyticsController(),
): Router {
  const router = Router();

  router.use(requireAuth());

  router.get("/_status", controller.getStatus);
  router.get("/dashboard", requirePermission("dashboard.view"), controller.getDashboard);
  router.get(
    "/csi-matrix",
    requirePermission(["dashboard.view", "survey.view"], "any"),
    controller.getCsiMatrix,
  );
  router.get("/export", requirePermission("dashboard.export"), controller.exportReport);

  return router;
}
