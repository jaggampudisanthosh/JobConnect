# JobConnect

**Your Career. Your Opportunities. Your Future.**

JobConnect is a full-stack hybrid job portal and recruitment management platform built on the MERN stack (`React 19 + Vite 8 + Tailwind CSS v4` + `Node.js + Express.js + MongoDB Atlas / Mongoose`). It connects job seekers, employers/recruiters, and platform administrators through verified hiring workflows, transparent rule-based matching, private resume access control, fixed-slot interview scheduling, real-time notifications, and immutable audit governance.

---

## Table of Contents

1. [Project Introduction](#1-project-introduction)
2. [Problem Statement](#2-problem-statement)
3. [Project Objectives](#3-project-objectives)
4. [Main Features](#4-main-features)
5. [Candidate, Recruiter, and Admin Modules](#5-candidate-recruiter-and-admin-modules)
6. [Technology Stack](#6-technology-stack)
7. [System Architecture](#7-system-architecture)
8. [Project Folder Structure](#8-project-folder-structure)
9. [Installation Requirements](#9-installation-requirements)
10. [Local Setup Instructions](#10-local-setup-instructions)
11. [Environment Configuration](#11-environment-configuration)
12. [Database Setup](#12-database-setup)
13. [Backend Startup](#13-backend-startup)
14. [Frontend Startup](#14-frontend-startup)
15. [Test Commands](#15-test-commands)
16. [Production Build Commands](#16-production-build-commands)
17. [Deployment Instructions](#17-deployment-instructions)
18. [Security Architecture](#18-security-architecture)
19. [API Reference](#19-api-reference)
20. [Known Limitations and Future Enhancements](#20-known-limitations-and-future-enhancements)

---

## 1. Project Introduction

JobConnect brings structured transparency to online hiring. Unlike opaque automated ranking portals or unrestricted job boards, JobConnect enforces strict employer verification prior to public job visibility, immutable application snapshots at submission time, deterministic 100-point rule-based matching with explainable skill-gap analysis, private Cloudinary resume delivery, real-time Socket.IO alerts, and comprehensive Admin governance backed by immutable audit logs.

## 2. Problem Statement

Traditional recruitment portals frequently suffer from:
- Unverified job listings and fraudulent employer postings reaching candidates.
- Opaque black-box matching scores that fail to explain why candidates do or do not fit a role.
- Unprotected resume URLs that allow unauthorized access outside active job applications.
- Mutable application records when candidates update resumes or recruiters edit job postings after submission.
- Lack of structured governance, appeal tracking, security event monitoring, and immutable audit accountability.

## 3. Project Objectives

- Verify every employer through Admin vetting before any posted jobs become visible to candidates or public search.
- Score job-candidate compatibility deterministically using an explainable 100-point formula without hidden weights or AI/ML fabrication.
- Protect candidate resumes and verification/appeal evidence in private/authenticated Cloudinary storage with authorized backend streaming and short-lived signed tokens.
- Preserve immutable application snapshots (`candidateProfileSnapshot`, `resumeSnapshot`, `jobSnapshot`, `matchingSnapshot`, `eligibilitySnapshot`) and append-only audit logs (`AuditLog`, `AdminLog`).
- Deliver reliable single-slot interview scheduling, private multi-interviewer feedback, real-time Socket.IO notifications, Resend email retries, and saved-search alerts.

## 4. Main Features

- **Role-Based Access Control:** Separate Candidate, Recruiter (multi-role company teams: `owner`, `company_admin`, `recruiter`, `hiring_manager`), and CLI-seeded Admin portals.
- **Company Verification & Appeals:** Verification submission with up to 5 private documents, Admin approve/reject/suspend decisions with mandatory reasons, 14-day appeal window, and late-appeal permission request workflows.
- **Trusted Job Publishing & Selective Reapproval:** First company job requires Admin approval; subsequent open jobs from trusted companies auto-publish; edits to live jobs distinguish minor updates from important changes requiring selective reapproval while keeping the authoritative public version live.
- **Deterministic 100-Point Matching & Skill Gaps:** Mandatory skills (`50`), Preferred skills (`20`), Experience (`15`), Education (`10`), Location/Work Mode (`5`) — full points awarded for empty categories without weight redistribution, normalized skill aliasing, prioritized gap breakdown, and Admin-managed learning resources.
- **Single Fixed-Slot Interviews & Private Feedback:** UTC + IANA timezone scheduling, dual-timezone display, multi-interviewer assignment, mandatory-reason cancellation, and multi-interviewer `InterviewFeedback` strictly isolated from candidates.
- **Real-Time & Scheduled Communication:** Cookie-authenticated Socket.IO room notifications (`user:<userId>`), `dedupeKey` duplicate protection, `EmailDeliveryRecord` retries, saved-search alerts, and distributed `BackgroundJobLock` lease scheduling.
- **Admin Governance & Platform Analytics:** Real MongoDB aggregation metrics, UTC daily trend charts, honest period-over-period comparisons, Admin user management with session revocation, immutable audit logs with sensitive-field redaction, and security telemetry resolution.

## 5. Candidate, Recruiter, and Admin Modules

- **Candidate Portal (`/candidate/*`):** Overview, Profile & Education/Experience/Projects/Certifications, Private Resume Management, Public Job Discovery (`/jobs`, `/jobs/:id`), Application Submission/Details/Withdrawal, Fixed-Slot Interviews (`/candidate/interviews`), Saved Searches & Job Alerts (`/candidate/saved-jobs`), Recommendations (`/candidate/recommendations`), Skill Gap Analysis (`/candidate/skill-gaps`), Learning Resources (`/candidate/learning`), Live Notifications (`/candidate/notifications`), Notification Preferences (`/candidate/settings`).
- **Recruiter Portal (`/recruiter/*`):** Overview, Company Profile & Logo, Company Verification & Appeals (`/recruiter/verification`), Team Invitations & Ownership Transfers (`/recruiter/team`), Job Management & Selective Edits (`/recruiter/jobs`), Applicant Pipeline & Private Resume Access (`/recruiter/applications`), Applicant Search (`/recruiter/candidates`), Fixed-Slot Interview & Private Feedback Management (`/recruiter/interviews`), Hiring Funnel Analytics (`/recruiter/analytics`), Live Notifications (`/recruiter/notifications`).
- **Admin Governance Portal (`/admin/*`):** Overview, Platform Analytics (`/admin/analytics`), User Management (`/admin/users`), Company Verification (`/admin/verifications`), Company Appeals (`/admin/appeals`), Late Appeal Permissions (`/admin/late-appeals`), Job Moderation (`/admin/jobs`), Standardized Skills & Requests (`/admin/skills`), Learning Resources (`/admin/learning-resources`), Immutable Audit Logs (`/admin/audit-logs`), Security Monitoring (`/admin/security`), Live Notifications (`/admin/notifications`).

## 6. Technology Stack

- **Frontend:** React 19, Vite 8 (Rolldown), Tailwind CSS v4, React Router v7, `lucide-react`, `socket.io-client`
- **Backend:** Node.js 24, Express.js 4, Mongoose 9, Socket.IO 4, Helmet, CORS, `express-rate-limit`, `cookie-parser`, `multer`, `bcrypt`, `jsonwebtoken`
- **Database:** MongoDB Atlas (replica set required for multi-document ACID transactions)
- **Media Storage:** Cloudinary (private/authenticated delivery)
- **Transactional Email:** Resend API

## 7. System Architecture

- **Client (`Vercel`):** Static React SPA served via `client/vercel.json` with SPA fallback rewrites, communicating with the backend via `fetch(..., { credentials: 'include' })` and `socket.io-client(..., { withCredentials: true })`. No auth tokens or secrets are stored in `localStorage` or `sessionStorage`.
- **API & WebSocket Server (`Render`):** Express REST API under `/api/*` + Socket.IO server attached to the HTTP server. Protected by Helmet headers, strict CORS allowlists, double-submit CSRF tokens, rate limiters, HttpOnly JWT access/refresh cookies with session rotation/reuse detection, and distributed background sweep scheduling (`BackgroundJobLock`).
- **Database (`MongoDB Atlas`):** Indexed collections across `users`, `auth_sessions`, `candidate_profiles`, `resumes`, `companies`, `company_memberships`, `company_invitations`, `company_ownership_transfers`, `company_verification_requests`, `company_appeals`, `late_appeal_permission_requests`, `jobs`, `job_approvals`, `job_edit_requests`, `applications`, `application_reviews`, `interviews`, `interview_feedbacks`, `notifications`, `email_delivery_records`, `saved_searches`, `skills`, `custom_skill_requests`, `learning_resources`, `candidate_learning_items`, `job_match_recommendations`, `background_job_locks`, `admin_logs`, `audit_logs`, and `security_events`.

## 8. Project Folder Structure

```text
JobConnect/
├── client/                        # React 19 + Vite 8 + Tailwind CSS v4 SPA
│   ├── src/
│   │   ├── app/                   # App shell and React Router configuration
│   │   ├── components/            # Shared UI kit (Button, Modal, FormField, Badge, etc.) & Layouts
│   │   ├── features/              # Feature modules (auth, home, jobs, candidate, recruiter, admin, notifications)
│   │   ├── services/              # Centralized API client with CSRF & silent token refresh
│   │   └── utils/                 # Dual-timezone formatting helpers
│   ├── .env.example               # Frontend environment template
│   ├── package.json
│   ├── vercel.json                # Vercel SPA rewrite & security headers
│   └── vite.config.js             # Vite 8 + Tailwind v4 + vendor code-splitting
├── server/                        # Node.js + Express + Mongoose + Socket.IO backend
│   ├── scripts/
│   │   └── seedAdmin.js           # CLI-only secure Admin account provisioning
│   ├── src/
│   │   ├── config/                # Database connection & env validation
│   │   ├── controllers/           # Route controllers per domain
│   │   ├── middleware/            # Auth, RBAC, company membership, CSRF, rate limits, uploads, error handler
│   │   ├── models/                # Mongoose schemas, indexes, immutability hooks & constants
│   │   ├── routes/                # Express routers mounted at /api/*
│   │   ├── services/              # Core business logic, matching, Cloudinary, Resend, scheduler, analytics
│   │   └── utils/                 # AppError, cookies, JWT, bcrypt password, crypto, redaction, cache
│   ├── tests/                     # Node native test suites covering Phases 3–12
│   ├── .env.example               # Backend environment template (no real credentials)
│   └── package.json
├── docs/
│   └── database-architecture.md   # Collection schemas, indexes, TTLs, retention & transactions
├── render.yaml                    # Render Web Service blueprint for server/
├── .gitignore
└── README.md
```

## 9. Installation Requirements

- **Node.js:** `v20+` (verified on Node.js `v24.21.0`)
- **npm:** `v10+` *(On Windows PowerShell if execution policy restricts `npm.ps1`, run `npm.cmd`)*
- **MongoDB Atlas** cluster (M0+ replica set for transactions)
- **Cloudinary** account (for private/authenticated media delivery)
- **Resend** account (for live email delivery)

## 10. Local Setup Instructions

```bash
# 1. Install backend dependencies
cd server
npm install
cp .env.example .env

# 2. Install frontend dependencies
cd ../client
npm install
cp .env.example .env
```

Fill `server/.env` and `client/.env` with your local credentials (never commit `.env`).

## 11. Environment Configuration

See [server/.env.example](file:///C:/Users/SANTHOSH/JobConnect/server/.env.example) and [client/.env.example](file:///C:/Users/SANTHOSH/JobConnect/client/.env.example).

Key backend variables:
- `NODE_ENV`, `PORT` (`5000` local, `10000` Render)
- `FRONTEND_URL`, `CLIENT_URL`, `ALLOWED_ORIGINS` (exact origin allowlist; comma-separated)
- `MONGODB_URI`, `MONGODB_DB_NAME`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (distinct, 32+ chars)
- `COOKIE_SAME_SITE` (`lax` locally, `none` cross-origin prod), `COOKIE_SECURE` (`false` locally, `true` HTTPS prod), `COOKIE_DOMAIN`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_FOLDER`, `MEDIA_SIGNED_URL_TTL_SECONDS`
- `RESEND_API_KEY`, `EMAIL_FROM`
- `ENABLE_BACKGROUND_SCHEDULER`, `SCHEDULER_INTERVAL_MS`
- `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (used only by `npm run seed:admin`)

Frontend variables:
- `VITE_API_URL` (e.g., `http://localhost:5000/api` locally or `https://your-render-service.onrender.com/api` in production; **no server secrets in `VITE_*`**)

When `NODE_ENV=production`, `validateProductionEnv()` validates critical configuration (`MONGODB_URI`, `MONGODB_DB_NAME`, distinct 32+ char JWT secrets, `FRONTEND_URL`, `ALLOWED_ORIGINS`) at startup and exits cleanly if misconfigured.

## 12. Database Setup

1. Create a MongoDB Atlas cluster (or local MongoDB replica set) and place the connection URI in `server/.env` as `MONGODB_URI`.
2. Mongoose automatically registers schema indexes (`unique`, partial unique indexes on active applications and scheduled interviews, TTL on `auth_sessions.expiresAt`, and query/sort indexes).
3. Seed the initial Admin account via CLI (public Admin registration is permanently disabled):
   ```bash
   cd server
   npm run seed:admin
   ```
   See [docs/database-architecture.md](file:///C:/Users/SANTHOSH/JobConnect/docs/database-architecture.md) for full schema, TTL, retention, and transaction details.

## 13. Backend Startup

```bash
cd server
npm run dev       # Development watch mode
# or
npm start         # Production startup
```

Verify health endpoint: `GET http://localhost:5000/api/health`.

## 14. Frontend Startup

```bash
cd client
npm run dev       # Starts Vite dev server (default http://localhost:5173)
```

## 15. Test Commands

```bash
# Backend unit, integration, security, and performance suites (Node native test runner)
cd server
npm test

# Frontend ESLint check
cd ../client
npm run lint
```

*(Note: Backend automated suites run against in-memory Mongoose-compatible stores and mocked external Cloudinary/Resend clients so they execute reliably offline without exposing live credentials.)*

## 16. Production Build Commands

```bash
cd client
npm run build     # Outputs chunked production bundle to client/dist/
npm run preview   # Previews built bundle locally
```

## 17. Deployment Instructions

1. **GitHub:** Push repository to GitHub (`.gitignore` excludes `node_modules/`, `.env`, `dist/`, `coverage/`, logs, and `.vite/`).
2. **MongoDB Atlas:** Configure Network Access and database user; copy SRV URI.
3. **Backend on Render:**
   - Connect repo using [render.yaml](file:///C:/Users/SANTHOSH/JobConnect/render.yaml) (`rootDir: server`, `buildCommand: npm ci`, `startCommand: npm start`, `healthCheckPath: /api/health`).
   - Set secret environment variables in Render (`MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CLOUDINARY_*`, `RESEND_API_KEY`, `EMAIL_FROM`, `FRONTEND_URL`, `ALLOWED_ORIGINS`).
   - Run `npm run seed:admin` once via Render Shell.
4. **Frontend on Vercel:**
   - Import repo in Vercel with **Root Directory** set to `client`.
   - Set `VITE_API_URL=https://<your-render-service>.onrender.com/api`.
   - [client/vercel.json](file:///C:/Users/SANTHOSH/JobConnect/client/vercel.json) configures SPA rewrites and security headers automatically.

## 18. Security Architecture

- **Session & Token Security:** Short-lived JWT access tokens + rotating refresh tokens stored solely in `HttpOnly` cookies; refresh token reuse revokes the entire token family and records a `SecurityEvent`.
- **CSRF & Headers:** Double-submit HMAC-hashed CSRF cookie (`X-CSRF-Token`), `helmet` headers, strict `ALLOWED_ORIGINS` CORS policy, and tiered endpoint rate limiters.
- **Media & Resume Privacy:** Magic-byte + MIME + extension validation, HMAC-signed asset tokens for verification/appeal docs, private/authenticated Cloudinary assets streamed only after backend membership/application authorization checks.
- **Socket.IO Isolation:** Handshake parses HttpOnly cookies, checks `User` status and active `AuthSession`, and restricts joins to `user:<userId>`.
- **Audit Immutability & Redaction:** Schema pre-hooks prevent updates/deletes on `AuditLog` and `AdminLog`; recursive key redaction strips passwords, tokens, hashes, secrets, and private Cloudinary identifiers from logs and telemetry responses.

## 19. API Reference

All endpoints are served under `/api`:

- **Health:** `GET /api/health`
- **Auth:** `GET /api/auth/csrf-token`, `POST /api/auth/register/candidate`, `POST /api/auth/register/recruiter`, `POST /api/auth/verify-email`, `POST /api/auth/resend-verification`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/me`
- **Public Jobs & Skills:** `GET /api/jobs`, `GET /api/jobs/:jobId`, `GET /api/jobs/companies/:companyId/logo`, `GET /api/skills`, `POST /api/skills/requests`, `GET /api/skills/requests/mine`
- **Candidate:** `GET/PATCH /api/candidate/profile`, `GET/POST /api/candidate/resumes`, `PATCH/POST/DELETE /api/candidate/resumes/:resumeId/*`, `GET/PATCH/DELETE /api/candidate/projects/*`, `GET/POST/PATCH/DELETE /api/candidate/certifications/*`, `GET /api/candidate/matches/:jobId`, `GET /api/candidate/recommendations`, `POST /api/candidate/recommendations/refresh`, `POST /api/candidate/recommendations/:jobId/dismiss`, `GET /api/candidate/skill-gaps`, `GET /api/candidate/learning-resources`, `GET/POST/PATCH/DELETE /api/candidate/learning-items/*`, `GET /api/candidate/interviews`, `GET /api/candidate/interviews/:interviewId`, `GET/POST/PATCH/DELETE /api/candidate/saved-searches/*`
- **Applications:** `GET /api/applications/resumes`, `GET /api/applications/prepare/:jobId`, `POST /api/applications`, `GET /api/applications/mine`, `GET /api/applications/:applicationId`, `GET /api/applications/:applicationId/resume/file`, `POST /api/applications/:applicationId/withdraw`
- **Companies & Recruiters:** `GET/POST /api/companies`, `GET/PATCH /api/companies/:companyId`, `GET/POST/DELETE /api/companies/:companyId/logo/*`, `GET/POST /api/companies/:companyId/verification*`, `GET/POST /api/companies/:companyId/appeals*`, `POST /api/companies/:companyId/late-appeals`, `GET/POST/PATCH/DELETE /api/companies/:companyId/team|invitations|members|ownership-transfers/*`, `GET/POST/PATCH /api/companies/:companyId/jobs*`, `GET/PATCH/POST /api/companies/:companyId/applications*`, `GET/POST/PATCH /api/companies/:companyId/interviews*`
- **Notifications:** `GET /api/notifications`, `GET /api/notifications/unread-count`, `POST /api/notifications/read-all`, `PATCH /api/notifications/:notificationId/read`, `GET/PATCH /api/notifications/preferences`
- **Admin Governance & Analytics:** `GET /api/admin/analytics/{overview,users,companies,jobs,applications,interviews,trends,governance-activity}`, `GET/PATCH /api/admin/users/*`, `GET/PATCH /api/admin/companies/*`, `GET/PATCH /api/admin/verification-requests/*`, `GET/PATCH /api/admin/appeals/*`, `GET/PATCH /api/admin/late-appeals/*`, `GET/POST/PATCH /api/admin/jobs*`, `GET/PATCH /api/admin/job-edit-requests*`, `GET/POST/PATCH /api/admin/{skills,skill-requests,learning-resources}*`, `GET /api/admin/audit-logs`, `GET/PATCH /api/admin/security-events*`

## 20. Known Limitations and Future Enhancements

- **Live External Providers:** Automated test suites verify business logic with in-memory stores and mocked Cloudinary/Resend providers; live end-to-end execution requires valid MongoDB Atlas (replica set), Cloudinary, and Resend credentials in `.env`.
- **Single Fixed-Slot Interviews (v1):** Candidate self-confirmation, candidate-initiated rescheduling, and automated calendar `.ics` sync are intentionally excluded from v1 and scoped for future enhancement.
- **Multi-Instance Scheduler:** Background sweeps use a database lease lock (`BackgroundJobLock`) and can optionally be run on a dedicated Render worker (`ENABLE_BACKGROUND_SCHEDULER=false` on web instances) at higher scale.
