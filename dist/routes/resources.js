"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const resourceController_1 = require("../controllers/resourceController");
const resourcesRouter = (0, express_1.Router)();
resourcesRouter.use(auth_1.authenticate);
// ── List and create ───────────────────────────────────────────────────────
resourcesRouter.get("/", resourceController_1.getResourcesHandler); // GET  /api/resources
resourcesRouter.post("/", resourceController_1.createResourceHandler); // POST /api/resources (counsellor only — enforced in controller)
// ── Single resource ───────────────────────────────────────────────────────
resourcesRouter.get("/:id", resourceController_1.getResourceHandler); // GET    /api/resources/:id  (records a view)
resourcesRouter.patch("/:id", resourceController_1.updateResourceHandler); // PATCH  /api/resources/:id  (own counsellor only)
resourcesRouter.delete("/:id", resourceController_1.deleteResourceHandler); // DELETE /api/resources/:id  (own counsellor only)
// ── Actions ───────────────────────────────────────────────────────────────
resourcesRouter.patch("/:id/pin", resourceController_1.pinResourceHandler); // PATCH /api/resources/:id/pin      (own counsellor)
resourcesRouter.post("/:id/react", resourceController_1.reactToResourceHandler); // POST  /api/resources/:id/react     (all — like/dislike)
resourcesRouter.post("/:id/report", resourceController_1.reportResourceHandler); // POST  /api/resources/:id/report    (all)
resourcesRouter.get("/:id/views", resourceController_1.getResourceViewsHandler); // GET   /api/resources/:id/views     (own counsellor)
exports.default = resourcesRouter;
//# sourceMappingURL=resources.js.map