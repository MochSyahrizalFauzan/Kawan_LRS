import { Router } from "express";
import { ComplaintsController } from "./complaints.controller.js";

export function createComplaintsRouter(
  controller: ComplaintsController = new ComplaintsController(),
): Router {
  const router = Router();
  router.get("/_status", controller.getStatus);
  return router;
}