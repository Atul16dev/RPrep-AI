# RPrep AI — Complete Project Audit Report

## 1. Project Overview

**RPrep AI** is a full-stack AI-powered interview-preparation web application. Users upload a PDF resume, provide a self-description, and paste a target job description to generate a structured interview preparation report containing a match score, interviewer feedback, technical questions, behavioral questions, skill gaps, and an interactive multi-phase preparation roadmap.

### Core Stack
- **Frontend:** React 19 (`react@^19.2.8`), Vite 8 (`vite@^8.2.0`), React Router 7 (`react-router@^7.18.2`), Axios, SCSS + CSS Modules, `@react-oauth/google`, `lucide-react`, `jspdf` + `jspdf-autotable`, Oxlint.
- **Backend:** Node.js (`>=20.19.0`), Express 5 (`express@^5.2.1`), Mongoose 9 (`mongoose@^9.7.4`), `@google/genai`, `pdf-parse` v2, `multer` v2, `bcryptjs`, `jsonwebtoken`, `google-auth-library`, `nodemailer`, `cloudinary`, `zod` v4.
- **Database:** MongoDB (users, pending registrations, password resets, blacklisted JWTs, interview reports).
- **Deployment & CI:** React SPA + Vercel serverless proxy (`Frontend/api/[...path].js`) and GitHub Actions CI (`.github/workflows/ci.yml`).

---

## 2. Existing Architecture Analysis

### Folder Structure
- `Backend/`
  - `server.js`: Validates required startup env vars, connects to MongoDB, starts HTTP server, and registers `SIGINT`/`SIGTERM` graceful shutdown handlers.
  - `src/app.js`: Configures `X-Request-Id` correlation IDs, structured HTTP request logs, security headers, `express.json({ limit: "100kb" })`, `cookie-parser`, strict `cors`, `/health`, `/api/auth`, `/api/interview`, 404 JSON handler, and centralized error handler.
  - `src/config/`: `database.js` (Mongoose connection + TTL index sync), `cloudinary.js` (Cloudinary v2 config).
  - `src/models/`: `user.model.js`, `pendingRegistration.model.js`, `passwordReset.model.js`, `blacklist.model.js`, `interviewReport.model.js`.
  - `src/middlewares/`: `auth.middleware.js` (`authUser`), `file.middleware.js` (`upload` for PDFs, `profileImageUpload` for avatars), `rateLimit.middleware.js`.
  - `src/controllers/`: `auth.controller.js`, `interview.controller.js`.
  - `src/routes/`: `auth.routes.js`, `interview.routes.js`.
  - `src/services/`: `ai.service.js`, `email.service.js`.
  - `src/utils/`: `crypto.util.js`.
  - `test/app.test.js`: Automated API and unit tests using `node --test`.
- `Frontend/`
  - `src/services/apiClient.js`: Shared Axios instance with `withCredentials`, timeout, and 401 unauthorized callback.
  - `src/main.jsx`, `src/App.jsx`, `src/app.routes.jsx`: Bootstrap, conditional `GoogleOAuthProvider`, `AuthProvider`, `InterviewProvider`, and React Router routes (`/`, `/login`, `/register`, `/dashboard`, `/profile`, `/history`, `/interview/:id`, `*`).
  - `src/pages/`: `Landing.jsx`, `NotFound.jsx`.
  - `src/components/`: `Navbar.jsx`, `ProfileMenu.jsx`, `HeroSection.jsx`, `FeaturesSection.jsx`, `HowItWorksSection.jsx`, `ReportPreviewSection.jsx`, `BenefitsSection.jsx`, `FAQSection.jsx`, `CTASection.jsx`, `Footer.jsx`, `LoadingScreen.jsx`.
  - `src/features/auth/`: Context/definition, `useAuth`, `auth.api.js`, `Protected.jsx`, `Login.jsx`, `Register.jsx`, `Profile.jsx`.
  - `src/features/interview/`: Context/definition, `useInterview`, `interview.api.js`, `utils/reportUtils.js`, `utils/reportUtils.test.js`, `Home.jsx`, `History.jsx`, `interview.jsx`.
  - `api/[...path].js` & `api/proxy.test.js`: Vercel same-origin API proxy and tests.

### API Routes Summary
- **Health:** `GET /health` (200 when Mongoose `readyState === 1`, 503 otherwise).
- **Auth (`/api/auth`):**
  - `POST /register`, `POST /verify-registration-otp`, `POST /resend-registration-otp`
  - `POST /login`, `POST /google`, `GET /logout`, `GET /get-me`
  - `POST /forgot-password`, `POST /reset-password`
  - `PUT /profile` (multipart image + `displayName`)
- **Interview (`/api/interview`):**
  - `POST /` (authenticated, multipart PDF resume + `jobDescription` + `selfDescription`)
  - `GET /` (authenticated, paginated history with `?q=` search)
  - `GET /:interviewId` (authenticated, user-scoped report detail)
  - `DELETE /:interviewId` (authenticated, user-scoped report deletion)
  - `PATCH /:interviewId/progress` (authenticated, user-scoped roadmap task completion)

---

## 3. All Identified Issues

### CRITICAL
1. **Uncontrolled Form Inputs + Unmounting on `loading` Wiped User Input & Errors (`Login.jsx`, `Register.jsx`, `Home.jsx`, `useAuth.js`, `Protected.jsx`)**
   - Uncontrolled `<input>` and `<textarea>` elements lost typed values whenever `<LoadingScreen />` mounted/unmounted.
   - `AuthContext.loading` was overloaded across both initial session hydration and mutations, causing `Protected.jsx` to unmount `ProfilePage` during saves and destroy `profileMessage`.
2. **`getMeController` Crashed with `TypeError` When User Document Was Missing (`auth.controller.js`)**
   - Missing null guard on `userModel.findById(req.user.id)` caused a 500 crash instead of 401 when a deleted user held a valid JWT.
3. **Unbounded JWT Blacklist Growth & Missing Index (`blacklist.model.js`)**
   - `blacklistTokenSchema` lacked a TTL index and token index, causing unbounded collection growth and O(N) lookups.

### HIGH
4. **Duplicate `GET /api/auth/get-me` Requests (`useAuth.js`)** — Session check lived inside `useAuth()` rather than `AuthProvider`, firing 4–5 parallel requests on landing.
5. **AI Response Validation & JSON Parsing Ran Outside Retry Loop (`ai.service.js`)** — Transient malformed AI output bypassed retries and returned 503 instead of retrying or returning 502; Zod allowed empty strings; eager `GoogleGenAI` construction triggered missing-key warnings during tests.
6. **Missing PDF Magic-Byte Validation, Empty-Text Guard & PDF.js Memory Cleanup (`interview.controller.js`, `file.middleware.js`)** — Missing multer `fileFilter`, `%PDF-` magic-byte check, `pdfParser.destroy()` cleanup, 400 error for corrupted PDFs, and empty-text rejection for scanned PDFs.
7. **Unhandled Async Rejections & Race Conditions in `auth.controller.js`** — Missing `try/catch` in 9 controllers, login account-enumeration error strings, OTP sent prior to persistence/rollback, expired pending registration blocking, missing `maxAge` on cookies, and `E11000` race handling.
8. **Missing Rate Limiting, Security Headers & JSON Bounds (`app.js`, `routes/*.js`)** — Unbounded JSON payloads, exposed `X-Powered-By`, no security headers, and no rate limits on auth/OTP/AI endpoints.
9. **Missing `auth.middleware.js` Error Handling** — Blacklist DB query ran outside `try/catch` without `JWT_SECRET` / `decoded.id` checks.
10. **Error Modal Trapped Inside 3D-Transformed Card (`Home.jsx`)** — `.error-modal-backdrop` (`position: fixed`) was rendered inside 3D-transformed `.interview-input-group`.
11. **PDF Export Pagination & Dark-Mode Overflow Bugs (`interview.jsx`)** — Long feedback and tables near page bottoms overflowed off-page without page breaks or dark background fill.
12. **Vercel Rewrite & Proxy Edge Cases (`vercel.json`, `api/[...path].js`)** — `/(.*)` rewrite risked shadowing `/api/*`; `//evil.com/api/...` triggered 500s; upstream requests lacked timeouts.
13. **Missing `GoogleOAuthProvider` Guard & Missing 404 Route (`main.jsx`, `app.routes.jsx`)** — Empty `VITE_GOOGLE_CLIENT_ID` errored GSI; unknown paths lacked a styled 404 page.

### MEDIUM
14. **Mobile Navbar Full Reload & Global CSS Leakage (`Navbar.jsx`, `landing.scss`)** — Mobile `<a href="/history">` lacked `preventDefault()`; unscoped `nav` / `nav a` rules leaked globally.
15. **Missing Image Magic-Byte Validation, Email Transporter Reuse & OTP Timing-Safe Comparison (`auth.controller.js`)** — Added `isValidImageSignature`, `timingSafeEqual`, 30s resend cooldown, and shared `email.service.js`.
16. **Missing Startup Env Validation & Graceful Shutdown (`server.js`)** — Infinite retry loop on missing `MONGO_URI`/`JWT_SECRET` and no `SIGINT`/`SIGTERM` handlers.
17. **Auth & Report UX Gaps (`Login.jsx`, `Register.jsx`, `interview.jsx`, `Footer.jsx`, `ProfileMenu.jsx`, `useAuth.js`)** — Added Back-to-Login, Change Email, success banners, `Escape` closing, Back button on report error screen, and logout cleanup.
18. **`oxlint` Warnings, Unsafe List Keys, Unoptimized Images & Outdated Docs** — Context export warnings, `report` initialized to `false`, non-unique React keys, ~1.9 MB uncompressed landing PNGs, duplicate Axios setup without 401 handling, and stale `Artify API` references in `README.md`.

### LOW
19. **Accessibility & Code Cleanliness (`Home.jsx`, `Navbar.jsx`, `interview.jsx`, `test/app.test.js`)** — Dead `.parallax-item` queries, keyboard support for file labels and brand logo, `ScoreDial` clamping/ARIA, `server.closeAllConnections()`, and expanded unit coverage.

---

## 4. Issues Fixed & Upgrades Implemented

### Security, Reliability & Architecture (Backend)
- Added [rateLimit.middleware.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/middlewares/rateLimit.middleware.js) and applied rate limits to `/api/auth/*` and `POST /api/interview`.
- Hardened [app.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/app.js) with `X-Request-Id` correlation headers, structured JSON request logging, security headers (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`, production `HSTS`), disabled `X-Powered-By`, `trust proxy` in production, and `express.json({ limit: "100kb" })`.
- Added startup env validation (`MONGO_URI`, `JWT_SECRET`) and graceful shutdown in [server.js](file:///d:/Newdxtop/Rprep%20AI/Backend/server.js).
- Added TTL index (`expiresAt`) and unique `token` index to [blacklist.model.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/models/blacklist.model.js).
- Hardened [auth.middleware.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/middlewares/auth.middleware.js) and [file.middleware.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/middlewares/file.middleware.js).
- Modularized [email.service.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/services/email.service.js) and [crypto.util.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/utils/crypto.util.js) out of [auth.controller.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/controllers/auth.controller.js), fixing `getMeController`, account enumeration, timing-safe OTP comparison, resend cooldowns, `E11000` race handling, cookie `maxAge`, and image signature verification.
- Updated [ai.service.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/services/ai.service.js) with lazy client initialization, non-empty Zod string validation, and full parse/validation retries.
- Updated [interviewReport.model.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/models/interviewReport.model.js), [database.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/config/database.js), [interview.controller.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/controllers/interview.controller.js), and [interview.routes.js](file:///d:/Newdxtop/Rprep%20AI/Backend/src/routes/interview.routes.js) with:
  - Lazy-loaded `pdf-parse`, `pdfParser.destroy()` cleanup, `%PDF-` magic-byte check, empty-text guard, and 60,000-char text cap.
  - `ensureRetentionTtlIndex()` via `collMod` on DB connect.
  - ReDoS-safe `?q=` search on `GET /api/interview`, `DELETE /api/interview/:interviewId`, and `PATCH /api/interview/:interviewId/progress` (`completedTasks`).

### Frontend Architecture, Performance & UX
- Unified Axios configuration into [apiClient.js](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/services/apiClient.js) with a 401 session-expiry interceptor wired to [auth.context.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/features/auth/auth.context.jsx).
- Split context definitions ([auth.context.definition.js](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/features/auth/auth.context.definition.js), [interview.context.definition.js](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/features/interview/interview.context.definition.js)), moved session hydration once into `AuthProvider`, and separated `initializing` from `actionLoading`.
- Fixed controlled form inputs, added password requirement hints (`evaluatePasswordRules`), success feedback, and navigation controls across [Login.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/features/auth/pages/Login.jsx), [Register.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/features/auth/pages/Register.jsx), [Profile.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/features/auth/pages/Profile.jsx), and [Home.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/features/interview/pages/Home.jsx) (plus character counters and relocated error modal).
- Enhanced [History.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/features/interview/pages/History.jsx) with debounced search and confirmed deletion, and enhanced [interview.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/features/interview/pages/interview.jsx) with Expand/Collapse All, Copy Answer buttons, interactive Roadmap progress checkboxes + progress bar, hardened PDF pagination, and error-screen Back navigation.
- Optimized landing assets: `logo.png` (688 KB → 35.6 KB, plus 11 KB `logo.webp`) and `ai-interview-report-preview.png` (1.25 MB → 634 KB PNG fallback, plus **76.9 KB** `ai-interview-report-preview.webp` via `<picture>` in [HeroSection.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/components/HeroSection.jsx)).
- Fixed [Navbar.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/components/Navbar.jsx), [ProfileMenu.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/components/ProfileMenu.jsx), [Footer.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/components/Footer.jsx), [landing.scss](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/components/landing.scss), [NotFound.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/pages/NotFound.jsx), [main.jsx](file:///d:/Newdxtop/Rprep%20AI/Frontend/src/main.jsx), [vercel.json](file:///d:/Newdxtop/Rprep%20AI/Frontend/vercel.json), and [\[...path\].js](file:///d:/Newdxtop/Rprep%20AI/Frontend/api/%5B...path%5D.js).
- Added [ci.yml](file:///d:/Newdxtop/Rprep%20AI/.github/workflows/ci.yml) and updated [README.md](file:///d:/Newdxtop/Rprep%20AI/README.md).

---

## 5. Testing & Verification Results

| Check | Command | Result | Details |
| --- | --- | --- | --- |
| **Backend Automated Tests** | `cd Backend && node --test --test-reporter=spec` | **PASS (12/12)** | Covers `/health`, security headers, `X-Request-Id`, 404/malformed JSON, anti-enumeration login, `get-me` 401 guard, register validation, interview auth/ObjectId/PDF magic bytes, AI schema/dedup, `DELETE`, `PATCH /progress`, ReDoS-safe `?q=`, and crypto utils (with DB models mocked). |
| **Frontend Unit & Proxy Tests** | `cd Frontend && npm test` | **PASS (8/8)** | Covers Vercel proxy forwarding, multipart streaming, non-API & protocol-relative 404 rejection, `scoreBand`, `clampScore`, `computePreparationProgress`, and `evaluatePasswordRules`. |
| **Frontend Linter** | `cd Frontend && npm run lint` | **PASS (0 errors, 0 warnings)** | Oxlint checked 37 files with 92 rules in 81ms. |
| **Frontend Production Build** | `cd Frontend && npm run build` | **PASS** | Vite v8.2.0 transformed 2095 modules and built `Frontend/dist` in 7.07s. |
| **Live Backend + MongoDB Smoke Test** | Ephemeral Express + `.env` `MONGO_URI` | **PASS** | Verified `Connected to Database`, TTL index sync check, structured JSON request logs, `GET /health` -> `200`, `DELETE` unauth -> `401`, and `PATCH /progress` unauth -> `401`. |

### Verification Limitations
- Live third-party calls (**Google Gemini generation**, **Gmail SMTP OTP delivery**, **Google OAuth token verification**, and **Cloudinary avatar uploads**) and interactive headless-browser E2E flows were not run against external live APIs.

---

## 6. Remaining Problems & Known Limitations

1. **In-Memory Rate Limiter Scope:** `rateLimit.middleware.js` stores counters in process memory; multi-instance backend deployments require a shared Redis store for global rate limiting.
2. **Backend Cold Import Time:** Importing `app.js` still takes ~15s in this environment due to loading Mongoose, `google-auth-library`, `@google/genai`, `cloudinary`, and `nodemailer` (even after lazy-loading `pdf-parse`).
3. **Frontend Component/Browser Tests:** `Frontend` has unit tests for the proxy and pure utilities (`node --test`), while React component/DOM interactions remain verified via static checks and build rather than Vitest/Playwright.
