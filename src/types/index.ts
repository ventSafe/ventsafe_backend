import { Request } from "express";

// ─── Auth & User Types ────────────────────────────────────────────────────────

export interface User {
  id: string;
  anonymous_id: string;
  public_key: string;
  public_key_fingerprint: string;
  gender: "male" | "female";
  role: "student" | "counsellor_pending" | "counselor" | "admin";
  anonymous_name?: string;
  signup_status: "keys_generated" | "pin_set" | "complete";
  agreed_to_terms: boolean;
  is_active: boolean;
  is_online: boolean;
  token_version?: number;
  last_seen?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface CreateUserPayload {
  anonymous_id: string;
  public_key: string;
  public_key_fingerprint: string;
  gender: "male" | "female";
  role?: "student" | "counsellor_pending" | "counselor" | "admin";
  anonymous_name?: string;
  agreed_to_terms: boolean;
}

export interface BlockchainIdentity {
  public_key: string;
  anonymous_id: string;
  did: string; // Decentralized Identifier
  network: string;
  created_at: Date;
}

export interface KeyPair {
  publicKey: string;
  privateKey: string;
  fingerprint: string;
}

// ─── Auth Request / Response Types ───────────────────────────────────────────

export interface SignupRequest {
  publicKey: string;
  gender: "male" | "female";
  agreeToTerms: boolean;
  role?: "student" | "counsellor_pending";
}

export interface SignupResponse {
  user: PublicUser;
  token: string;
  refreshToken: string;
  message: string;
}

export interface LoginRequest {
  publicKey: string;
  privateKey: string;
  signature?: string; // Optional ZK-proof signature
}

export interface LoginResponse {
  user: PublicUser;
  token: string;
  refreshToken: string;
  isNewUser: boolean;
  message: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface PublicUser {
  id: string;
  anonymousId: string;
  publicKey: string;
  publicKeyFingerprint: string;
  gender: "male" | "female";
  role: "student" | "counsellor_pending" | "counselor" | "admin";
  anonymousName?: string;
  signupStatus: "keys_generated" | "pin_set" | "complete";
  agreedToTerms: boolean;
  isOnline: boolean;
  createdAt: string;
}

// ─── JWT Types ────────────────────────────────────────────────────────────────

export interface JWTPayload {
  userId: string;
  anonymousId: string;
  role: string;
  tokenVersion?: number;
  sessionId?: string;
  iat?: number;
  exp?: number;
}

export interface JWTTokenPair {
  token: string;
  refreshToken: string;
}

// ─── Session Types ────────────────────────────────────────────────────────────

export interface Session {
  userId: string;
  anonymousId: string;
  publicKey: string;
  role: string;
  createdAt: number;
  expiresAt: number;
}

// ─── ZK Proof Types ──────────────────────────────────────────────────────────

export interface ZKProof {
  pi_a: string[];
  pi_b: string[][];
  pi_c: string[];
  protocol: string;
  curve: string;
}

export interface ZKVerificationKey {
  protocol: string;
  curve: string;
  vk_alpha_1: string[];
  vk_beta_2: string[][];
  vk_gamma_2: string[][];
  vk_delta_2: string[][];
  vk_alphabeta_12: string[][][];
  IC: string[][];
}

// ─── API Response Types ───────────────────────────────────────────────────────

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  statusCode: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// ─── Database Types ───────────────────────────────────────────────────────────

export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl: boolean;
  max: number; // Connection pool size
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
}

// ─── Error Types ─────────────────────────────────────────────────────────────

export class AppError extends Error {
  constructor(
    public message: string,
    public statusCode: number = 500,
    public code?: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

// ─── Middleware Types ─────────────────────────────────────────────────────────

export interface AuthenticatedRequest extends Request {
  user?: JWTPayload;
  userId?: string;
  anonymousId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: JWTPayload;
    }
  }
}

// ─── Mood / Mental Health Types ───────────────────────────────────────────────

export interface MoodEntry {
  id: string;
  user_id: string;
  mood: "very-bad" | "bad" | "neutral" | "good" | "very-good";
  intensity_score: number;
  notes?: string;
  created_at: Date;
}

export interface AIAnalysis {
  sentiment: "positive" | "neutral" | "negative";
  intensity_score: number;
  keywords: string[];
  categories: string[];
  risk_level: "low" | "moderate" | "high" | "critical";
  suggested_response?: string;
}

// ─── Counsellor Types ─────────────────────────────────────────────────────────

export type CounsellorTier = "volunteer" | "professional";
export type ApplicationStatus = "pending" | "approved" | "rejected";

export interface CounsellorVerification {
  id: string;
  user_id: string;
  tier: CounsellorTier;
  real_name_encrypted: string;
  email_encrypted: string;
  institution?: string;
  license_number_encrypted?: string;
  specialisations: string[];
  statement: string;
  document_url?: string;
  status: ApplicationStatus;
  admin_note?: string;
  reviewed_by?: string;
  reviewed_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface CounsellorApplicationRequest {
  tier: CounsellorTier;
  realName: string;
  email: string;
  institution?: string; // volunteer only
  licenseNumber?: string; // professional only
  specialisations: string[];
  statement: string;
  documentUrl?: string;
}

export interface AdminLoginRequest {
  username: string;
  password: string;
}

// ─── Admin Types ──────────────────────────────────────────────────────────────

export interface Admin {
  id: string;
  username: string;
  email: string;
  full_name: string;
  is_active: boolean;
  last_login?: Date;
  created_by?: string;
  created_at: Date;
  updated_at: Date;
}

export interface AdminLoginRequest {
  username: string;
  password: string;
}

export interface AdminLoginResponse {
  token: string;
  admin: {
    id: string;
    username: string;
    email: string;
    fullName: string;
  };
}

export interface CreateAdminRequest {
  username: string;
  password: string;
  email: string;
  fullName: string;
}

export interface AdminJWTPayload {
  adminId: string;
  role: "admin";
  username: string;
  iat?: number;
  exp?: number;
}

// ─── Counsellor Application (decrypted, for admin view) ───────────────────────

export interface CounsellorApplicationView {
  id: string;
  tier: CounsellorTier;
  status: ApplicationStatus;
  realName: string; // decrypted
  email: string; // decrypted
  licenseNumber?: string; // decrypted, professional only
  institution?: string; // volunteer only
  specialisations: string[];
  statement: string;
  documentUrl?: string;
  adminNote?: string;
  reviewedAt?: Date;
  reviewedByUsername?: string;
  createdAt: Date;
  anonymousName: string;
  anonymousId: string;
  gender: "male" | "female";
}


// ─────────────────────────────────────────────────────────────────────────────
// PASTE THESE AT THE BOTTOM of src/types/index.ts
// ─────────────────────────────────────────────────────────────────────────────

// ─── Post Types ───────────────────────────────────────────────────────────────

export type PostPrivacy =
  | 'private'
  | 'following_counsellors'
  | 'all_counsellors'
  | 'following_students'
  | 'all_students'
  | 'public';

export type PostCategory =
  | 'general'
  | 'academic_pressure'
  | 'financial_stress'
  | 'relationships'
  | 'family_issues'
  | 'health_concerns'
  | 'career_anxiety'
  | 'loneliness'
  | 'anxiety'
  | 'depression'
  | 'grief_and_loss'
  | 'trauma'
  | 'substance_use'
  | 'self_harm'
  | 'crisis_support'
  | 'counsellor_tip';

export type AiRiskLevel = 'low' | 'moderate' | 'high' | 'critical';
export type MoodValue = 'very-bad' | 'bad' | 'neutral' | 'good' | 'very-good';

export interface Post {
  id: string;
  user_id: string;
  content: string;
  category: PostCategory;
  privacy: PostPrivacy;
  intensity_level: number;
  is_anonymous: boolean;
  comments_count: number;
  likes_count: number;       // renamed from support_count — DB migration handles it
  dislikes_count: number;    // new column
  reposts_count: number;
  view_count: number;
  ai_risk_level: AiRiskLevel;
  ai_mood: MoodValue | null;
  is_flagged: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface CreatePostPayload {
  content: string;
  category: PostCategory;
  privacy: PostPrivacy;
  intensity_level?: number;
}

// PostView = what the API returns to the client.
// Includes author info, viewer's current reaction state, and repost context.
export interface PostView {
  id: string;
  content: string;
  category: PostCategory;
  privacy: PostPrivacy;
  intensity_level: number;
  ai_risk_level: AiRiskLevel;
  ai_mood: MoodValue | null;
  comments_count: number;
  likes_count: number;        // number of likes this post has
  dislikes_count: number;     // number of dislikes this post has
  reposts_count: number;
  is_flagged: boolean;
  created_at: string;
  // Author
  author_id: string;
  author_name: string;
  author_role: 'student' | 'counselor';
  author_tier: 'volunteer' | 'professional' | null;
  // Viewer's current reaction (so the UI can show the correct button state)
  viewer_has_liked: boolean;
  viewer_has_disliked: boolean;
  viewer_has_reposted: boolean;
  // If this post appears in the feed as a repost (not directly posted)
  reposted_by_name?: string;
  reposted_by_id?: string;
  reposted_at?: string;
}

// ─── Comment Types ────────────────────────────────────────────────────────────

export interface Comment {
  id: string;
  post_id: string;
  author_id: string;
  parent_id?: string;
  content: string;
  likes_count: number;
  is_flagged: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface CommentView {
  id: string;
  post_id: string;
  parent_id?: string;
  content: string;
  likes_count: number;
  created_at: string;
  author_id: string;
  author_name: string;
  author_role: 'student' | 'counselor';
  author_tier: 'volunteer' | 'professional' | null;
  viewer_has_liked: boolean;
}

export interface CreateCommentPayload {
  postId: string;
  parentId?: string;
  content: string;
}

// ─── Resource Types ───────────────────────────────────────────────────────────

export type ResourceCategory =
  | 'anxiety'
  | 'depression'
  | 'academic'
  | 'financial'
  | 'relationships'
  | 'family'
  | 'health'
  | 'crisis'
  | 'general';

export interface Resource {
  id: string;
  author_id: string;
  title: string;
  content: string;
  excerpt: string | null;
  category: ResourceCategory;
  is_pinned: boolean;
  is_published: boolean;
  view_count: number;
  likes_count: number;
  dislikes_count: number;
  created_at: Date;
  updated_at: Date;
}

export interface ResourceView {
  id: string;
  title: string;
  content: string;
  excerpt: string | null;
  category: ResourceCategory;
  is_pinned: boolean;
  is_published: boolean;
  view_count: number;
  likes_count: number;
  dislikes_count: number;
  created_at: string;
  author_id: string;
  author_name: string;
  author_tier: 'volunteer' | 'professional' | null;
  viewer_reaction: 'like' | 'dislike' | null;
}

export interface CreateResourcePayload {
  title: string;
  content: string;
  excerpt?: string;
  category: ResourceCategory;
  is_published?: boolean;
}

export interface UpdateResourcePayload {
  title?: string;
  content?: string;
  excerpt?: string;
  category?: ResourceCategory;
  is_published?: boolean;
}

// ─── Follow Types ─────────────────────────────────────────────────────────────

export interface Follow {
  id: string;
  follower_id: string;
  following_id: string;
  created_at: Date;
}

// Used by the /counsellors/online endpoint and the counsellor strip in vent-space
export interface CounsellorPublicProfile {
  id: string;
  anonymous_name: string;
  tier: 'volunteer' | 'professional';
  specialisations: string[];
  is_online: boolean;
  is_following: boolean;  // from THIS viewer's perspective
  follower_count: number;
}

// ─── Mood Types ───────────────────────────────────────────────────────────────

export interface CreateMoodPayload {
  mood: MoodValue;
  intensity_score: number;
  notes?: string;
}

export interface MoodEntryView {
  id: string;
  mood: MoodValue;
  intensity_score: number;
  notes: string | null;
  created_at: string;
}

// ─── Feed Query Params ────────────────────────────────────────────────────────

export interface FeedQueryParams {
  page?: number;
  limit?: number;
  category?: PostCategory;
  author_id?: string;
}