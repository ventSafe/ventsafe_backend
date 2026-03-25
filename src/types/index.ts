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
  gender: "male" | "female";
  agreeToTerms: boolean;
  role?: "student" | "counsellor_pending";
}

export interface SignupResponse {
  user: PublicUser;
  keyPair: KeyPair;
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

export interface AuthenticatedRequest extends Express.Request {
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
