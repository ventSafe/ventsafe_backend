"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_1 = require("../middleware/auth");
const postController_1 = require("../controllers/postController");
const postsRouter = (0, express_1.Router)();
// All routes require a valid JWT token
postsRouter.use(auth_1.authenticate);
// ── Feed & posts ──────────────────────────────────────────────────────────
postsRouter.get("/", postController_1.getFeedHandler); // GET  /api/posts
postsRouter.post("/", postController_1.createPostHandler); // POST /api/posts
postsRouter.get("/:id", postController_1.getPostByIdHandler); // GET /api/posts/:id
postsRouter.put("/:id", postController_1.editPostHandler); // PUT /api/posts/:id
postsRouter.delete("/:id", postController_1.deletePostHandler); // DELETE /api/posts/:id
// ── Reactions ─────────────────────────────────────────────────────────────
// Body: { reaction: 'like' | 'dislike' }
// Calling with the current reaction toggles it off (unlike / undislike)
postsRouter.post("/:id/react", postController_1.reactToPostHandler); // POST /api/posts/:id/react
postsRouter.post("/:id/repost", postController_1.repostHandler); // POST /api/posts/:id/repost
postsRouter.post("/:id/report", postController_1.reportPostHandler); // POST /api/posts/:id/report
postsRouter.get("/:id/likes", postController_1.getPostLikersHandler); // GET /api/posts/:id/likes
postsRouter.get("/:id/reposts", postController_1.getPostRepostersHandler); // GET /api/posts/:id/reposts
// ── Comments ──────────────────────────────────────────────────────────────
postsRouter.get("/:id/comments", postController_1.getCommentsHandler); // GET  /api/posts/:id/comments
postsRouter.post("/:id/comments", postController_1.createCommentHandler); // POST /api/posts/:id/comments
postsRouter.put("/:id/comments/:commentId", postController_1.editCommentHandler); // PUT /api/posts/:id/comments/:commentId
postsRouter.delete("/:id/comments/:commentId", postController_1.deleteCommentHandler); // DELETE /api/posts/:id/comments/:commentId
postsRouter.post("/:id/comments/:commentId/like", postController_1.likeCommentHandler); // POST /api/posts/:id/comments/:commentId/like
postsRouter.post("/:id/comments/:commentId/report", postController_1.reportCommentHandler); // POST /api/posts/:id/comments/:commentId/report
exports.default = postsRouter;
//# sourceMappingURL=posts.js.map