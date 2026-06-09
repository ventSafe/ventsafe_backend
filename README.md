<p align="center">
  <img src="../ventsafe-frontend/public/images/logo-white.png" alt="VentSafe Logo" width="200" style="background:#000562; border-radius:12px; padding:16px;" />
</p>

# VentSafe — Backend API

> **Node.js · Express · TypeScript · PostgreSQL · Redis · Socket.IO · Firebase**

The VentSafe backend is a secure REST API + WebSocket server providing anonymous mental health services for Nigerian tertiary institution students.

---

## Table of Contents

1. [Tech Stack](#tech-stack)
2. [Project Structure](#project-structure)
3. [Environment Variables](#environment-variables)
4. [Getting Started](#getting-started)
5. [Startup Sequence](#startup-sequence)
6. [API Routes Reference](#api-routes-reference)
7. [Authentication & Authorization](#authentication--authorization)
8. [Database & Migrations](#database--migrations)
9. [Real-Time (Socket.IO)](#real-time-socketio)
10. [Email Service](#email-service)
11. [Firebase Integration](#firebase-integration)
12. [Rate Limiting](#rate-limiting)
13. [Error Handling](#error-handling)
14. [Logging](#logging)
15. [Docker Deployment](#docker-deployment)
16. [Key Design Decisions](#key-design-decisions)

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20+ |
| Framework | Express.js 4 |
| Language | TypeScript 5 |
| Database | PostgreSQL (via `pg`) |
| Cache / Rate-limit | Redis (via `ioredis`) |
| Real-Time | Socket.IO 4 with Redis Adapter |
| Auth | JWT (jsonwebtoken) + bcryptjs |
| Crypto | node-forge, snarkjs (ZK Proofs) |
| Push Notifications | Firebase Admin SDK (FCM) |
| Email | Nodemailer |
| HTTP Security | Helmet, CORS, express-rate-limit |
| Logging | Winston |
| Containerization | Docker + docker-compose |

---

## Project Structure

```
ventsafe-backend/
├── src/
│   ├── index.ts                   # Bootstrap entry point
│   ├── app.ts                     # Express app factory (middleware + routes)
│   │
│   ├── config/
│   │   ├── database.ts            # PostgreSQL connection pool + health check
│   │   ├── redis.ts               # Redis client initialization
│   │   └── migrate.ts             # Database schema migrations (SQL DDL)
│   │
│   ├── routes/
│   │   ├── auth.ts                # /api/auth  — signup, login, refresh, logout
│   │   ├── posts.ts               # /api/posts — social feed CRUD + reactions
│   │   ├── resources.ts           # /api/resources — mental health resources
│   │   ├── mood.ts                # /api/mood — daily mood logging
│   │   ├── counsellor.ts          # /api/counsellor(s) — applications + discovery
│   │   ├── admin.ts               # /api/admin — admin dashboard + management
│   │   └── chat.ts                # /api/chat — session management + message history
│   │
│   ├── controllers/
│   │   ├── authController.ts      # signup, login, refresh, logout, getMe, …
│   │   ├── postController.ts      # CRUD posts, reactions, comments, reposts, …
│   │   ├── resourceController.ts  # CRUD resources, reactions, views, pin
│   │   ├── moodController.ts      # save mood, latest mood, mood history
│   │   ├── counsellorControllers.ts # apply, status, online list, follow
│   │   ├── chatController.ts      # sessions, messages, device token
│   │   └── adminController.ts     # dashboard, user management, applications
│   │
│   ├── services/
│   │   ├── authService.ts         # Key-pair verification, token generation
│   │   ├── postService.ts         # Feed algorithms, reaction logic
│   │   ├── resourceService.ts     # Resource business logic
│   │   ├── moodService.ts         # Mood data aggregation
│   │   ├── counsellorService.ts   # Application review, follow logic
│   │   ├── adminService.ts        # Admin management, dashboard metrics
│   │   ├── userRepository.ts      # Low-level user DB queries
│   │   ├── emailService.ts        # Nodemailer templates + delivery
│   │   └── firebase.ts            # Firebase Admin SDK init + FCM
│   │
│   ├── middleware/
│   │   ├── auth.ts                # JWT authenticate middleware
│   │   ├── rateLimit.ts           # API, auth, and key-gen rate limiters
│   │   └── errorHandler.ts        # Global 404 + error handler
│   │
│   ├── sockets/
│   │   ├── index.ts               # Socket.IO server init + event handlers
│   │   └── presence.ts            # Counsellor online/offline presence tracking
│   │
│   ├── blockchain/
│   │   └── keys.ts                # RSA + ZK proof key verification utilities
│   │
│   ├── types/                     # Shared TypeScript interfaces
│   └── utils/
│       └── logger.ts              # Winston logger config
│
├── Dockerfile
├── docker-compose.yml
├── .env
├── tsconfig.json
└── package.json
```

---

## Environment Variables

Create a `.env` file in `ventsafe-backend/`:

```env
# Server
NODE_ENV=development
PORT=5000

# Frontend (CORS allowed origins, comma-separated)
FRONTEND_URL=http://localhost:3000

# PostgreSQL
DATABASE_URL=postgresql://user:password@localhost:5432/ventsafe

# Redis
REDIS_URL=redis://localhost:6379

# JWT Secrets
JWT_SECRET=your-super-secret-jwt-key
JWT_REFRESH_SECRET=your-super-secret-refresh-key
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=30d

# Admin Seed (first admin account)
ADMIN_EMAIL=admin@ventsafe.ng
ADMIN_PASSWORD=SuperSecureAdminPassword123!

# Email (SMTP)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=noreply@ventsafe.ng
SMTP_PASS=your-app-password
EMAIL_FROM=VentSafe <noreply@ventsafe.ng>

# Firebase (push notifications)
FIREBASE_PROJECT_ID=your-firebase-project-id
```

---

## Getting Started

```bash
# Install dependencies
npm install

# Start PostgreSQL and Redis (via Docker)
docker-compose up -d postgres redis

# Run database migrations
npm run db:migrate

# Start development server (hot-reload)
npm run dev
# → http://localhost:5000

# Production build
npm run build
npm run start

# Health check
curl http://localhost:5000/health
```

---

## Startup Sequence

`src/index.ts` runs a `bootstrap()` function in this order:

```
1. checkDatabaseConnection()  — verify PostgreSQL is reachable
2. runMigrations()            — apply schema DDL (idempotent)
3. seedFirstAdmin()           — create admin from .env if no admins exist
4. initRedis()                — connect Redis (non-fatal if unavailable)
5. verifyEmailConnection()    — verify SMTP reachability
6. initFirebase()             — initialize Firebase Admin SDK
7. app.listen(PORT)           — start HTTP server
8. initSockets(server)        — attach Socket.IO to the HTTP server
9. graceful shutdown hooks     — SIGTERM / SIGINT handlers
```

---

## API Routes Reference

### Auth — `/api/auth`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/signup` | Public | Create anonymous account, generate key pair |
| POST | `/login` | Public | Login with public + private key |
| POST | `/refresh` | Public (cookie) | Refresh access token using httpOnly cookie |
| POST | `/logout` | Private | End current session |
| POST | `/logout/all` | Private | End all sessions (all devices) |
| GET | `/me` | Private | Get current authenticated user |
| POST | `/verify-keys` | Public | Verify key pair (forgot PIN flow) |
| DELETE | `/account` | Private | Permanently delete account |
| POST | `/pin-confirmed` | Private | Signal that PIN was saved (step 3 of signup) |
| POST | `/check-account` | Public | Check if public key exists → `{exists, role}` |
| POST | `/check-associated` | Private | Check if an alias+role combination exists |
| PUT | `/heartbeat` | Private | Update user last-seen timestamp |

---

### Posts (Social Feed) — `/api/posts`

All routes require authentication.

| Method | Path | Description |
|---|---|---|
| GET | `/` | Get paginated social feed |
| POST | `/` | Create a new vent / post |
| PUT | `/:id` | Edit own post |
| DELETE | `/:id` | Delete own post |
| POST | `/:id/react` | Like or dislike a post (toggle) |
| POST | `/:id/repost` | Repost a post |
| POST | `/:id/report` | Report a post |
| GET | `/:id/likes` | List users who liked a post |
| GET | `/:id/reposts` | List users who reposted |
| GET | `/:id/comments` | Get comments on a post |
| POST | `/:id/comments` | Add a comment |
| PUT | `/:id/comments/:commentId` | Edit own comment |
| DELETE | `/:id/comments/:commentId` | Delete own comment |
| POST | `/:id/comments/:commentId/like` | Like a comment |
| POST | `/:id/comments/:commentId/report` | Report a comment |

---

### Resources — `/api/resources`

All routes require authentication. Create/edit/delete restricted to counsellors (enforced in controller).

| Method | Path | Description |
|---|---|---|
| GET | `/` | List mental health resources |
| POST | `/` | Create resource (counsellor only) |
| GET | `/:id` | Get single resource (records a view) |
| PATCH | `/:id` | Update resource (own counsellor) |
| DELETE | `/:id` | Delete resource (own counsellor) |
| PATCH | `/:id/pin` | Pin/unpin resource |
| POST | `/:id/react` | Like or dislike a resource |
| POST | `/:id/report` | Report a resource |
| GET | `/:id/views` | View count analytics (own counsellor) |

---

### Mood Tracking — `/api/mood`

All routes require authentication.

| Method | Path | Description |
|---|---|---|
| POST | `/` | Log today's mood |
| GET | `/latest` | Get most recent mood entry |
| GET | `/history` | Get mood history (paginated) |
| GET | `/students` | Get mood data for followed students (counsellors only) |

---

### Counsellors — `/api/counsellor` & `/api/counsellors`

Both paths are mounted (singular for legacy, plural for frontend use).

| Method | Path | Description |
|---|---|---|
| POST | `/apply` | Apply to become a counsellor |
| GET | `/status` | Check own application status |
| GET | `/online` | List currently online counsellors |
| GET | `/following` | Counsellors the current student follows |
| GET | `/followers` | Follower insights for current counsellor |
| GET | `/followers/list` | Full follower list |
| POST | `/:id/follow` | Follow or unfollow a counsellor |
| GET | `/students` | List active students (counsellors only) |

---

### Chat — `/api/chat`

All routes require authentication.

| Method | Path | Description |
|---|---|---|
| POST | `/sessions` | Initialize a new chat session |
| GET | `/sessions` | Get all active sessions for current user |
| GET | `/sessions/:sessionId/messages` | Load chat history |
| POST | `/sessions/:sessionId/messages` | Save a message |
| POST | `/device-token` | Register FCM device token for push notifications |

---

### Admin — `/api/admin`

Admin routes use a separate JWT stored in an httpOnly cookie (`admin-token`). Most write operations require super-admin privileges.

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/login` | Public | Admin login |
| POST | `/logout` | Admin | End admin session |
| GET | `/me` | Admin | Get current admin profile |
| GET | `/dashboard` | Admin | Platform metrics overview |
| GET | `/admins` | Super Admin | List all admin accounts |
| POST | `/admins` | Super Admin | Create a new admin |
| DELETE | `/admins/:id` | Super Admin | Deactivate an admin |
| PATCH | `/admins/:id/promote` | Super Admin | Promote to super admin |
| PATCH | `/admins/:id/demote` | Super Admin | Demote from super admin |
| GET | `/applications` | Admin | List all counsellor applications |
| GET | `/applications/pending` | Admin | List pending applications only |
| POST | `/applications/:id/approve` | Admin | Approve a counsellor application |
| POST | `/applications/:id/reject` | Admin | Reject a counsellor application |
| GET | `/users` | Admin | List all platform users |
| PATCH | `/users/:id/deactivate` | Super Admin | Deactivate a user account |
| PATCH | `/users/:id/activate` | Super Admin | Reactivate a user account |

---

### Health Check

```
GET /health
→ { status: "ok", service: "ventsafe-api", timestamp, version }
```

---

## Authentication & Authorization

### User Auth (JWT)

- **Access token**: short-lived (15 min), sent as `Authorization: Bearer <token>` header
- **Refresh token**: long-lived (30 days), stored as `httpOnly` cookie (`ventsafe-token`) — XSS-proof

The `authenticate` middleware (`src/middleware/auth.ts`) validates the Bearer token on every protected route.

### Anonymous Identity

Users are identified by their **RSA public key**, not by email or phone. The server:
1. Verifies the submitted private key can decrypt a challenge signed by the public key
2. Issues a JWT tied to an internal `userId` (UUID), never exposed to the client

### Admin Auth (Separate JWT)

Admin sessions use a **different JWT secret** stored in a separate `admin-token` httpOnly cookie. The `adminAuthenticate` middleware (inline in `routes/admin.ts`) validates it independently of user tokens.

Admin roles:
- `admin` — can view dashboard, manage applications, view users
- Super admin (`isSuperAdmin: true`) — can also create/deactivate admins and ban users

---

## Database & Migrations

**Database**: PostgreSQL  
**Connection**: Managed via `pg` connection pool (`src/config/database.ts`)  
**Migrations**: SQL DDL in `src/config/migrate.ts` — runs automatically at startup and is **idempotent** (uses `IF NOT EXISTS` guards).

### Core Tables

| Table | Purpose |
|---|---|
| `users` | All platform users (students + counsellors) |
| `posts` | User vents / posts |
| `comments` | Comments on posts |
| `post_reactions` | Like / dislike records |
| `reposts` | Repost records |
| `reports` | Reported content |
| `resources` | Mental health resources (counsellor-created) |
| `resource_reactions` | Like / dislike on resources |
| `resource_views` | View tracking per resource |
| `mood_entries` | Daily mood logs per user |
| `chat_sessions` | Active double-blind chat sessions |
| `messages` | Chat messages |
| `counsellor_applications` | Counsellor onboarding requests |
| `follows` | Student → counsellor follow relationships |
| `admin_users` | Admin account table |
| `refresh_tokens` | Refresh token store (for revocation) |
| `device_tokens` | FCM push notification tokens |

---

## Real-Time (Socket.IO)

Socket.IO is initialized in `src/sockets/index.ts` and attached to the HTTP server after Express starts.

### Event Flow

```
Client connects:
  socket.handshake.auth.token → JWT verified server-side

Student sends message:
  client: socket.emit("message", { sessionId, content })
  server: validates session, broadcasts to room
  server: persists to messages table

Counsellor presence:
  On connect → mark online in Redis + notify followers
  On disconnect → mark offline + notify followers
  Tracked in src/sockets/presence.ts
```

### Redis Adapter

When deployed with multiple server instances, the Redis adapter (`@socket.io/redis-adapter`) ensures events are broadcast across all instances correctly.

---

## Email Service

`src/services/emailService.ts` uses **Nodemailer** for transactional email.

Use cases:
- Counsellor application status (approved / rejected)
- Admin account creation notifications
- Crisis escalation alerts (when AI detects critical risk)

---

## Firebase Integration

`src/services/firebase.ts` initializes the Firebase Admin SDK using the service account JSON.

Used for:
- **FCM push notifications** — notifying counsellors of new chat messages when the app is in background
- Device tokens registered via `POST /api/chat/device-token`

---

## Rate Limiting

Three rate limiters are defined in `src/middleware/rateLimit.ts`:

| Limiter | Applied To | Limit |
|---|---|---|
| `apiRateLimiter` | All `/api/*` routes | General request cap |
| `authRateLimiter` | `/api/auth/signup`, `/api/auth/login` | Prevents brute-force login |
| `keyGenRateLimiter` | `/api/auth/signup` only | Prevents key-generation abuse |

When Redis is available, rate limiting state is stored in Redis (distributed — safe across multiple instances). Falls back to in-memory if Redis is unavailable.

---

## Error Handling

Global error handling is managed in `src/middleware/errorHandler.ts`:

- **`notFound`** middleware — catches unmatched routes, returns `404 { success: false, message: "Route not found" }`
- **`errorHandler`** middleware — catches all errors thrown in route handlers, returns `{ success: false, message, code }` with appropriate HTTP status codes

All errors are logged via Winston before responding to the client.

---

## Logging

`src/utils/logger.ts` configures a **Winston** logger with:
- `console` transport (colorized in development)
- `logs/` file transport (JSON format in production)

Log levels used: `error`, `warn`, `info`, `http` (Morgan stream)

---

## Docker Deployment

```bash
# Build and start all services
docker-compose up --build

# Services started:
#   api        → localhost:5000
#   postgres   → localhost:5432
#   redis      → localhost:6379
```

The `Dockerfile` performs a multi-stage TypeScript build:
1. `npm run build` (tsc → dist/)
2. Production image runs `node dist/index.js`

---

## Key Design Decisions

| Decision | Rationale |
|---|---|
| RSA key-pair auth (no passwords) | Zero PII stored — true anonymity |
| httpOnly cookie for refresh token | XSS-proof — JS cannot read it |
| Separate admin JWT | Admin sessions isolated from user sessions |
| Idempotent migrations at startup | No manual migration step needed in dev/CI |
| Redis for rate limiting | Distributed safe across multiple API instances |
| Redis adapter for Socket.IO | Enables horizontal scaling of WebSocket server |
| Double-blind chat sessions | Neither party can identify the other |
| Winston structured logging | Machine-readable logs for production monitoring |
| Helmet + CORS + rate-limit | Defense-in-depth HTTP security |
| Firebase FCM for push | Background notifications without persistent WS connection |
