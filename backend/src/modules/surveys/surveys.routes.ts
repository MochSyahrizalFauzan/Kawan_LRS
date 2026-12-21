import { Router } from "express";
import { SurveysController } from "./surveys.controller.js";

export function createSurveysRouter(
  controller: SurveysController = new SurveysController(),
): Router {
  const router = Router();
  router.get("/_status", controller.getStatus);
  return router;
}