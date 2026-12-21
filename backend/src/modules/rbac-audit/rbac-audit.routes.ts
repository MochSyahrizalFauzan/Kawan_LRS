import { Router } from "express";
import { RbacAuditController } from "./rbac-audit.controller.js";

export function createRbacAuditRouter(
  controller: RbacAuditController = new RbacAuditController(),
): Router {
  const router = Router();
  router.get("/_status", controller.getStatus);
  return router;
}