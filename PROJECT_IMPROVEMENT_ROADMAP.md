# RPrep AI — Project Improvement Roadmap

This roadmap tracks implemented upgrades alongside the remaining strategic enhancements to scale **RPrep AI** further.

> **Note:** Core Quick Wins and Production-Ready foundation items (static image optimization + WebP `<picture>`, shared Axios `apiClient` + 401 handler, `DELETE` & `?q=` search on report history, interactive Roadmap progress tracking, Expand/Collapse All, Copy Answer, lazy `pdf-parse`, structured logging + `X-Request-Id`, `collMod` TTL sync, GitHub Actions CI, expanded unit tests, and `README.md` cleanup) have already been implemented and verified.

---

## 1. Quick Wins (Remaining)

### 1.1 Add Request Body / Query Sanitization & Centralized Validation Schemas
- **What needs to be improved:** Replace ad-hoc `if` validation checks across `auth.controller.js` and `interview.controller.js` with reusable Zod request-validation middleware (leveraging `zod` already installed in `Backend/package.json`).
- **Why it is important:** Centralizes error formatting and prevents schema drift between controllers.
- **Expected benefits:** Cleaner controllers, uniform `400` validation payloads, and reduced boilerplate.
- **Implementation complexity:** Easy
- **Priority:** Medium

### 1.2 Reusable Candidate Self-Description / Resume Profile Defaults
- **What needs to be improved:** Optionally allow logged-in users to save their default `selfDescription` in `userModel` so repeat applicants do not have to retype their bio for every job application.
- **Why it is important:** Reduces friction when preparing for multiple job interviews in one session.
- **Expected benefits:** Faster report creation and higher repeat engagement.
- **Implementation complexity:** Easy
- **Priority:** Medium

---

## 2. Important Improvements

### 2.1 Automated Frontend Component & E2E Browser Tests
- **What needs to be improved:** Introduce Vitest + React Testing Library for component tests (`Login`, `Register`, `Home`, `History`, `InterviewReport`) and Playwright for end-to-end flows across mobile/desktop viewports.
- **Why it is important:** Currently only backend API routes, proxy behavior, and pure frontend utilities are covered by automated tests (`node --test`).
- **Expected benefits:** Automated regression protection for UI state, accessibility, modals, and responsive layouts.
- **Implementation complexity:** Medium
- **Priority:** High

### 2.2 Staging QA & External Error Monitoring (Sentry)
- **What needs to be improved:** Connect an error-tracking SDK (e.g. Sentry) in Express and React and execute a full staging QA pass covering live Gemini generation, Gmail SMTP OTPs, Google OAuth, and Cloudinary image uploads.
- **Why it is important:** Real external APIs (timeouts, quota limits, SMTP deliverability) cannot be fully validated with mocked unit tests alone.
- **Expected benefits:** Real-time production alerting and verified third-party integration reliability.
- **Implementation complexity:** Easy
- **Priority:** High

### 2.3 History Text Index & Database Query Tuning
- **What needs to be improved:** Add a MongoDB text or trigram-friendly index on `InterviewReport` (`position`, `jobDescription`) once report volume grows beyond basic regex filtering.
- **Why it is important:** Regex `$or` scans per user scale fine for dozens/hundreds of reports, but indexed search stays fast at larger scale.
- **Expected benefits:** Predictable query latency as user history grows.
- **Implementation complexity:** Medium
- **Priority:** Low

---

## 3. Advanced Improvements

### 3.1 Distributed Rate Limiting & Token Revocation with Redis
- **What needs to be improved:** Replace in-memory `rateLimit.middleware.js` and MongoDB `blacklistTokens` lookups with Redis (`ioredis`) for O(1) distributed rate limiting and JWT revocation.
- **Why it is important:** In-memory rate limits are per-process and do not share state across horizontally scaled containers or serverless workers.
- **Expected benefits:** Horizontally scalable abuse protection and lower MongoDB read load on every authenticated request.
- **Implementation complexity:** Medium
- **Priority:** High

### 3.2 Refresh Token Rotation & Multi-Session Management
- **What needs to be improved:** Replace the single 1-day JWT cookie with short-lived access tokens (15 min) paired with rotated `HttpOnly` refresh tokens and a "Sign out of all devices" endpoint.
- **Why it is important:** Limits exposure window if a token is compromised and supports active session revocation.
- **Expected benefits:** Stronger session lifecycle security and seamless multi-device UX.
- **Implementation complexity:** Hard
- **Priority:** Medium

### 3.3 Asynchronous Job Queue for AI Report Generation
- **What needs to be improved:** Move PDF parsing and Gemini API execution into a background worker/queue (e.g., BullMQ + Redis) with SSE or polling progress updates (`Parsing PDF` → `Analyzing Gaps` → `Building Roadmap`).
- **Why it is important:** Synchronous HTTP requests risk 504 gateway timeouts on Vercel/reverse proxies if Gemini latency spikes.
- **Expected benefits:** Eliminates proxy timeouts, supports resilient retries, and improves perceived performance.
- **Implementation complexity:** Hard
- **Priority:** High

### 3.4 Modularize Auth Controller & Split `landing.scss` / Adopt TypeScript
- **What needs to be improved:** Split `auth.controller.js` into dedicated domain services (`token.service.js`, `otp.service.js`, `cloudinary.service.js`), split `landing.scss` (3,340 lines) into section-level partials/modules, and incrementally adopt TypeScript.
- **Why it is important:** Keeps large modules maintainable and catches API contract mismatches at compile time.
- **Expected benefits:** Smaller CSS chunks, cleaner separation of concerns, and stronger type safety.
- **Implementation complexity:** Hard
- **Priority:** Medium

---

## 4. Future Features (AI/ML & Product Differentiation)

### 4.1 Interactive AI Mock Interview Practice Mode
- **What needs to be improved:** Let candidates answer generated technical and behavioral questions in a practice mode (text or voice via Web Speech API) and receive instant AI rubric scoring, STAR-method feedback, and follow-up probing questions.
- **Why it is important:** Evolves RPrep AI from static report generation into an active interview coaching loop.
- **Expected benefits:** Higher engagement, repeat sessions, and stronger product differentiation.
- **Implementation complexity:** Hard
- **Priority:** High

### 4.2 ATS Resume Keyword & Bullet Rewrite Suggestions
- **What needs to be improved:** Extend the Gemini report schema with ATS keyword gap analysis and tailored resume bullet rewrite suggestions matched to the target job description.
- **Why it is important:** Helps candidates get past resume screening before the interview stage.
- **Expected benefits:** End-to-end value from application optimization through interview prep.
- **Implementation complexity:** Medium
- **Priority:** Medium

### 4.3 Match Score Trend & Skill Readiness Analytics
- **What needs to be improved:** Add a personal analytics view summarizing `matchScore` trends, completed roadmap tasks, and recurring skill gaps across applications.
- **Why it is important:** Shows candidates measurable progress across interviews over time.
- **Expected benefits:** Improved retention and clearer preparation focus.
- **Implementation complexity:** Medium
- **Priority:** Low

---

## 5. Implementation Horizon

- **Immediate (Staging / Pre-Launch):** Set up Sentry error tracking, run end-to-end staging QA across live Gemini/SMTP/Google OAuth/Cloudinary credentials, and enable the GitHub Actions CI workflow on `main`.
- **Near-Term (Next 2–4 Weeks):** Add Vitest + Playwright E2E coverage, centralized Zod request-validation middleware, and reusable candidate bio defaults.
- **Long-Term (Scale & AI Evolution):** Introduce Redis for rate limiting/token revocation, move AI report generation to an async job queue + SSE, and launch Interactive Mock Interview practice + ATS resume tailoring.
