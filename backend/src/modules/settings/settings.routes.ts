import { Router } from "express";
import { SettingsController } from "./settings.controller.js";

export function createSettingsRouter(
  controller: SettingsController = new SettingsController(),
): Router {
  const router = Router();
  router.get("/_status", controller.getStatus);
  return router;
}