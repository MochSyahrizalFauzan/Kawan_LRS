import { Router } from "express";
import { PublicPortalController } from "./public-portal.controller.js";

export function createPublicPortalRouter(
  controller: PublicPortalController = new PublicPortalController(),
): Router {
  const router = Router();
  router.get("/_status", controller.getStatus);
  return router;
}