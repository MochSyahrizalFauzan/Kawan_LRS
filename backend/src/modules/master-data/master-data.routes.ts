import { Router } from "express";
import { MasterDataController } from "./master-data.controller.js";

export function createMasterDataRouter(
  controller: MasterDataController = new MasterDataController(),
): Router {
  const router = Router();
  router.get("/_status", controller.getStatus);
  return router;
}