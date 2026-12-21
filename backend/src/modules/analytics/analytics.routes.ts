import { Router } from "express";
import { AnalyticsController } from "./analytics.controller.js";

export function createAnalyticsRouter(
  controller: AnalyticsController = new AnalyticsController(),
): Router {
  const router = Router();
  router.get("/_status", controller.getStatus);
  return router;
}