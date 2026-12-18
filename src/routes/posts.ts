import { Router } from "express";
import { authenticate } from "../middleware/auth";
import {
  createPostHandler,
  getFeedHandler,
  getPostByIdHandler,
  reactToPostHandler,
  repostHandler,
  reportPostHandler,
  deletePostHandler,
  getCommentsHandler,
  createCommentHandler,
  likeCommentHandler,
  reportCommentHandler,
  editPostHandler,
  editCommentHandler,
  deleteCommentHandler,
  getPostLikersHandler,
  getPostRepostersHandler,
} from "../controllers/postController";

const postsRouter = Router();

// All routes require a valid JWT token
postsRouter.use(authenticate);

// ── Feed & posts ──────────────────────────────────────────────────────────
postsRouter.get("/", getFeedHandler); // GET  /api/posts
postsRouter.post("/", createPostHandler); // POST /api/posts
postsRouter.get("/:id", getPostByIdHandler); // GET /api/posts/:id
postsRouter.put("/:id", editPostHandler); // PUT /api/posts/:id
postsRouter.delete("/:id", deletePostHandler); // DELETE /api/posts/:id

// ── Reactions ─────────────────────────────────────────────────────────────
// Body: { reaction: 'like' | 'dislike' }
// Calling with the current reaction toggles it off (unlike / undislike)
postsRouter.post("/:id/react", reactToPostHandler); // POST /api/posts/:id/react
postsRouter.post("/:id/repost", repostHandler); // POST /api/posts/:id/repost
postsRouter.post("/:id/report", reportPostHandler); // POST /api/posts/:id/report
postsRouter.get("/:id/likes", getPostLikersHandler); // GET /api/posts/:id/likes
postsRouter.get("/:id/reposts", getPostRepostersHandler); // GET /api/posts/:id/reposts

// ── Comments ──────────────────────────────────────────────────────────────
postsRouter.get("/:id/comments", getCommentsHandler); // GET  /api/posts/:id/comments
postsRouter.post("/:id/comments", createCommentHandler); // POST /api/posts/:id/comments
postsRouter.put("/:id/comments/:commentId", editCommentHandler); // PUT /api/posts/:id/comments/:commentId
postsRouter.delete("/:id/comments/:commentId", deleteCommentHandler); // DELETE /api/posts/:id/comments/:commentId
postsRouter.post("/:id/comments/:commentId/like", likeCommentHandler); // POST /api/posts/:id/comments/:commentId/like
postsRouter.post("/:id/comments/:commentId/report", reportCommentHandler); // POST /api/posts/:id/comments/:commentId/report

export default postsRouter;
