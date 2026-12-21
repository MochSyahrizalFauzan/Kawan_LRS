import { Router } from "express";
import { requireAuth, requirePermission } from "../../core/auth-security/index.js";
import { MasterDataController } from "./master-data.controller.js";

/**
 * Router MOD-06 Master Data Proyek & Personel (`/api/master-data/*`).
 */
export function createMasterDataRouter(
  controller: MasterDataController = new MasterDataController(),
): Router {
  const router = Router();

  router.use(requireAuth());

  router.get("/_status", controller.getStatus);

  // Master Proyek
  router.get("/projects", requirePermission("master.view"), controller.listProjects);
  router.post("/projects", requirePermission("master.manage"), controller.createProject);
  router.patch("/projects/:id", requirePermission("master.manage"), controller.updateProject);
  router.delete("/projects/:id", requirePermission("master.manage"), controller.deleteProject);

  // Master Personel Pendamping
  router.get("/personnel", requirePermission("master.view"), controller.listPersonnel);
  router.post("/personnel", requirePermission("master.manage"), controller.createPersonnel);
  router.patch("/personnel/:id", requirePermission("master.manage"), controller.updatePersonnel);
  router.delete("/personnel/:id", requirePermission("master.manage"), controller.deletePersonnel);

  return router;
}
