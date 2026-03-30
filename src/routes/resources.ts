import { Router as ResourceRouter } from "express";
import { authenticate as resourceAuth } from "../middleware/auth";
import {
  getResourcesHandler,
  getResourceHandler,
  createResourceHandler,
  updateResourceHandler,
  deleteResourceHandler,
  pinResourceHandler,
  reactToResourceHandler,
  reportResourceHandler,
  getResourceViewsHandler,
} from "../controllers/resourceController";

const resourcesRouter = ResourceRouter();

resourcesRouter.use(resourceAuth);

// ── List and create ───────────────────────────────────────────────────────
resourcesRouter.get("/", getResourcesHandler); // GET  /api/resources
resourcesRouter.post("/", createResourceHandler); // POST /api/resources (counsellor only — enforced in controller)

// ── Single resource ───────────────────────────────────────────────────────
resourcesRouter.get("/:id", getResourceHandler); // GET    /api/resources/:id  (records a view)
resourcesRouter.patch("/:id", updateResourceHandler); // PATCH  /api/resources/:id  (own counsellor only)
resourcesRouter.delete("/:id", deleteResourceHandler); // DELETE /api/resources/:id  (own counsellor only)

// ── Actions ───────────────────────────────────────────────────────────────
resourcesRouter.patch("/:id/pin", pinResourceHandler); // PATCH /api/resources/:id/pin      (own counsellor)
resourcesRouter.post("/:id/react", reactToResourceHandler); // POST  /api/resources/:id/react     (all — like/dislike)
resourcesRouter.post("/:id/report", reportResourceHandler); // POST  /api/resources/:id/report    (all)
resourcesRouter.get("/:id/views", getResourceViewsHandler); // GET   /api/resources/:id/views     (own counsellor)

export default resourcesRouter;
