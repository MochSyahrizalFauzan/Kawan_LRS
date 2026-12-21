import { Router } from "express";
import { QrLinksController } from "./qr-links.controller.js";

export function createQrLinksRouter(
  controller: QrLinksController = new QrLinksController(),
): Router {
  const router = Router();
  router.get("/_status", controller.getStatus);
  return router;
}