# RPrep AI

RPrep AI is a full-stack application that generates **AI-powered interview-preparation reports** from a user's **resume PDF, self-description, and job description**.

It consists of a React/Vite frontend and an Express/MongoDB backend, with support for AI-generated reports, authentication, email verification, password reset, Google sign-in, and profile photo uploads.

---

## ✨ Features

* 📄 **Resume PDF Parsing & Reusable Saved Profile** — Upload PDF resumes (max 3 MB) parsed in memory or 1-click reuse saved profile bio & resume summary
* 🎯 **Experience-Level & Round Focus Calibration** — Tailor interview depth (`Fresher`, `Early-Career`, `Senior`) and round focus (`Full Loop`, `DSA & Core CS`, `System Design`, `Behavioral`)
* 🤖 **Async AI Report Generation with Live SSE Progress** — Non-blocking `202 Accepted` worker queue streaming real-time progress over SSE (`Redis Pub/Sub` + `EventEmitter`) with polling fallback
* 🎙️ **Interactive AI Mock Interview Coach** — Sample answers hidden by default with `Practice Answer` vs `View Sample Answer` choices, Web Speech voice dictation, 4-dimension rubric evaluation, and follow-up probing questions
* 📝 **ATS Resume Check & Bullet Rewrites** — Keyword match/missing matrix and side-by-side ATS bullet improvement suggestions with 1-click copy and PDF export
* 📊 **Personal Readiness Analytics Dashboard** — Account-wide average match score, chronological score trend chart, preparation completion, mock practice scores, and recurring skill gaps
* 🛡️ **Hardened Auth & Session Lifecycle** — Short-lived `15m` access JWTs + `7d` rotating `HttpOnly` refresh sessions with reuse detection, `Sign Out All Devices`, centralized Zod request validation, Google OAuth, OTP verification, and cascade `DELETE /api/auth/account`
* ⚡ **Redis Acceleration with Graceful Fallback** — Atomic Redis fixed-window rate limiting, O(1) JWT revocation, SHA-256 AI response caching, and daily generation quota (falling back cleanly to MongoDB/memory locally)
* 🐳 **Docker & Full Automated Testing** — Multi-container `docker-compose.yml` (`Frontend`, `Backend`, `MongoDB`, `Redis`), optional Sentry monitoring, Vitest + React Testing Library, Playwright E2E, Oxlint, and GitHub Actions CI

---

## 🏗️ Tech Stack

| Layer             | Technology                                                |
| ----------------- | --------------------------------------------------------- |
| Frontend          | React 19, Vite 8, React Router, Sass Modules, Lucide      |
| Backend           | Node.js 22, Express 5, Mongoose 9, Zod 4, Multer          |
| Database & Cache  | MongoDB (Text & TTL Indexes), Redis (`ioredis`)           |
| AI Engine         | Google Gemini (`gemini-3.5-flash-lite` + multi-model failover) |
| Authentication    | Short-lived JWT + Rotating Refresh Cookies, Google OAuth  |
| Email & Storage   | Nodemailer (SMTP), Cloudinary                             |
| Quality & DevOps  | Docker Compose, GitHub Actions, Vitest, Playwright, Oxlint, Sentry |

---

## 🔄 System Architecture

```mermaid
flowchart LR
  User["Candidate Browser\n(React 19 + SSE + Web Speech)"] -->|"Same-Origin /api Proxy\n(Vite Dev / Vercel / Nginx)"| API["Express 5 API\n(Zod Validation + Auth Middleware)"]

  subgraph Security["Auth & Abuse Protection"]
    API --> JWT["15m Access Cookie +\n7d Rotating Refresh Sessions"]
    API --> RL["Distributed Fixed-Window\nRate Limiter"]
  end

  subgraph AsyncPipeline["Async AI Report & Mock Interview Pipeline"]
    API -->|"202 jobId"| Queue["Worker Queue\n(PDF Parse + Hash Cache + Quota)"]
    Queue -->|"Multi-Model Failover"| Gemini["Google Gemini API\n(3.5-flash-lite -> 3.5-flash)"]
    Queue -->|"Pub/Sub Events"| SSE["Live SSE Progress Stream\n(/api/interview/jobs/:id/stream)"]
  end

  subgraph Persistence["Data, Cache & Observability"]
    Queue --> Mongo[("MongoDB\nReports, Analytics, Text Index, TTL")]
    Queue <--> Redis[("Redis / Upstash\nAI Cache, Quota, Rate Limit, Revocation")]
    API -.->|"Optional DSN"| Sentry["Sentry Error Monitoring"]
  end
```

---

## 📁 Project Structure

```text
Rprep AI/
├── Backend/
│   ├── src/
│   │   ├── config/          # MongoDB, Redis (ioredis), Cloudinary, optional Sentry
│   │   ├── controllers/     # Auth, Reports, Job Stream, Analytics, Mock Practice
│   │   ├── middlewares/     # authUser, Zod validateRequest, rateLimit, Multer
│   │   ├── models/          # User, InterviewReport, ReportJob, AiCache, RefreshSession
│   │   ├── services/        # Gemini failover, Async Queue, AI Cache/Quota, Email, Blacklist
│   │   └── validators/      # Centralized Zod schemas
│   ├── test/                # Node test runner integration & unit suite
│   ├── Dockerfile
│   ├── .env.example
│   └── package.json
│
├── Frontend/
│   ├── api/                 # Vercel serverless same-origin proxy + tests
│   ├── e2e/                 # Playwright end-to-end Chromium specs
│   ├── src/
│   │   ├── components/      # AppHeader, ErrorBoundary, LoadingScreen, Landing sections
│   │   ├── config/          # Optional frontend Sentry initialization
│   │   └── features/        # Auth (Profile, Security, Danger Zone) & Interview Workspace
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── playwright.config.js
│   ├── vite.config.js
│   ├── .env.example
│   └── package.json
│
├── scripts/dev.js           # Unified root dev runner
├── .github/workflows/ci.yml # CI: Backend tests, Frontend Vitest, Oxlint, Vite build, Playwright E2E
├── docker-compose.yml       # Full stack: Frontend + Backend + MongoDB + Redis
└── package.json
```

---

# 🚀 Local Setup

## Prerequisites

Make sure the following are installed:

* Node.js `20.19.0+` for the backend; frontend supports `20.19.0+` or `22.12.0+`
* npm
* MongoDB
* A Google GenAI API key
* Google OAuth credentials
* SMTP credentials for email functionality
* Cloudinary credentials for profile photo uploads

---

## 1. Clone the Repository

```bash
git clone <repository-url>
cd "Rprep AI"
```

## 2. Quick Start (Run Frontend & Backend Together)

From the root `Rprep AI` directory, you can install all dependencies and start both the Backend and Frontend in a single terminal:

```bash
npm run install:all
npm run dev
```

Once both servers are ready, all URLs (`http://localhost:5173`, `/dashboard`, `/history`, `/profile`, `/login`, `/register`, `http://localhost:3000/api`, and `http://localhost:3000/health`) are printed together in the terminal. Press `Ctrl+C` to stop both servers cleanly.

Other root scripts:
- `npm test` — Run Backend tests + Frontend unit & Vitest component tests
- `npm run test:e2e` — Run Playwright browser E2E suite
- `npm run lint` — Run Frontend Oxlint checks
- `npm run build` — Build Frontend production bundle
- `npm run docker:up` — Build and start full Docker Compose stack (`http://localhost:8080`)

---

# ⚙️ Backend Setup

Go to the backend directory:

```bash
cd Backend
```

Install dependencies:

```bash
npm install
```

Create the environment file:

```bash
cp .env.example .env
```

Then configure the required environment variables.

### Backend Environment Variables

| Variable                 | Purpose                                    |
| ------------------------ | ------------------------------------------ |
| `MONGO_URI`              | MongoDB connection string                  |
| `JWT_SECRET`             | JWT authentication secret                  |
| `GOOGLE_GENAI_API_KEY`   | Google GenAI API key for report generation |
| `GOOGLE_CLIENT_ID`       | Google OAuth web client ID                 |
| `SMTP_USER`              | SMTP account used for email services       |
| `SMTP_APP_PASSWORD`      | SMTP app password                          |
| `CLOUDINARY_CLOUD_NAME`  | Cloudinary cloud name                      |
| `CLOUDINARY_API_KEY`     | Cloudinary API key                         |
| `CLOUDINARY_API_SECRET`  | Cloudinary API secret                      |
| `PORT`                   | Backend server port                        |
| `CORS_ORIGIN`            | Allowed frontend origin(s)                 |
| `NODE_ENV`               | Application environment                    |
| `HISTORY_RETENTION_DAYS` | Report history retention period (default 30 days)                 |
| `REDIS_URL`              | Optional Redis connection URL for queue events, rate limit & cache |
| `AI_CACHE_DAYS`          | AI report cache TTL in days (default 7)                            |
| `DAILY_AI_REPORT_LIMIT`  | Max non-cached AI reports generated per user per day (default 15)  |
| `GEMINI_MODEL`           | Primary Gemini model name (default `gemini-3.5-flash-lite`)        |
| `SENTRY_DSN`             | Optional Sentry DSN for backend error monitoring                   |

### Run the Backend

Development:

```bash
npm run dev
```

Production:

```bash
npm start
```

The API listens on `PORT`, which defaults to:

```text
3000
```

The `/health` endpoint returns `200` when MongoDB is connected and `503` otherwise. Configure production hosting to use `/health` as its health-check path.

For local development, the default allowed frontend origin is:

```text
http://localhost:5173
```

Multiple origins can be specified in `CORS_ORIGIN` using commas.

---

# 💻 Frontend Setup

Open a new terminal and go to the frontend directory:

```bash
cd Frontend
```

Install dependencies:

```bash
npm install
```

Create the environment file:

```bash
cp .env.example .env
```

Configure the frontend environment variables.

### Frontend Environment Variables

| Variable                | Purpose                                  |
| ----------------------- | ---------------------------------------- |
| `VITE_GOOGLE_CLIENT_ID` | Google OAuth web client ID               |
| `VITE_API_URL`          | Backend API origin                       |
| `VITE_SENTRY_DSN`       | Optional Sentry DSN for UI error tracking |

`VITE_GOOGLE_CLIENT_ID` should use the same Google OAuth web client ID configured in the backend as `GOOGLE_CLIENT_ID`.

For local development, leave `VITE_API_URL` empty to use the local API at `http://localhost:3000`. For Vercel, remove or leave `VITE_API_URL` empty and set `BACKEND_API_URL` in the Vercel project environment to the deployed backend origin (without `/api`); requests then use the same-origin proxy so browser cookie restrictions do not block authentication. Redeploy after changing environment variables.

### Start the Frontend

```bash
npm run dev
```

---

# 🏭 Production Configuration

For production deployments, configure secrets through the hosting/deployment platform instead of committing them to source control.

The backend production environment should include:

```text
NODE_ENV=production
PORT=<production-port>
MONGO_URI=<mongodb-connection-string>
JWT_SECRET=<strong-unique-secret>
GOOGLE_GENAI_API_KEY=<google-genai-api-key>
GOOGLE_CLIENT_ID=<google-oauth-client-id>
SMTP_USER=<smtp-user>
SMTP_APP_PASSWORD=<smtp-app-password>
CLOUDINARY_CLOUD_NAME=<cloudinary-cloud-name>
CLOUDINARY_API_KEY=<cloudinary-api-key>
CLOUDINARY_API_SECRET=<cloudinary-api-secret>
CORS_ORIGIN=<deployed-frontend-origin>
HISTORY_RETENTION_DAYS=<retention-period>
```

### Production Security

* Use a strong, unique `JWT_SECRET`.
* Keep all credentials outside source control.
* Set `CORS_ORIGIN` to the exact deployed frontend origin(s).
* Use HTTPS in production.
* Authentication cookies use the `Secure` attribute in production.

---

# 📦 File Upload Limits

The application currently uses the following limits:

| Upload        | Limit |
| ------------- | ----: |
| Resume PDF    |  3 MB |
| Profile Image |  5 MB |

Resume uploads are held in memory during processing.

---

# 🗃️ Report History Retention

Generated report history is automatically retained according to:

```text
HISTORY_RETENTION_DAYS
```

The default retention period is:

```text
30 days
```

---

# 🔐 Environment & Secret Management

Never commit sensitive credentials to GitHub.

The following types of values should remain private:

* API keys
* JWT secrets
* Database connection strings
* OAuth credentials
* SMTP credentials
* Cloudinary secrets

Keep local secrets inside `.env` files and use `.env.example` only for safe variable-name documentation.

---

# 🧪 Checks

## Frontend

Unit & component tests (`node --test` + `Vitest`):

```bash
npm test
```

Playwright E2E tests (after `npx playwright install chromium`):

```bash
npm run test:e2e
```

Docker Compose full-stack preview (`Frontend` on `:8080`, `Backend` on `:3000`, `MongoDB`, `Redis`):

```bash
docker compose up --build
```

Lint:

```bash
npm run lint
```

Production build:

```bash
npm run build
```

The production frontend build is generated in:

```text
Frontend/dist
```

When the backend is hosted on a different origin, set:

```text
VITE_API_URL
```

to the deployed API origin before running the production build on hosts other than Vercel. On Vercel, set `BACKEND_API_URL` to the backend origin instead, and leave `VITE_API_URL` empty.

For a shared origin, `/api` can be routed to the backend while leaving `VITE_API_URL` empty.

## Backend

Automated tests:

```bash
npm test
```

Production start command:

```bash
npm start
```

---

# 🚀 Deployment

Before deploying:

1. Configure all required environment variables on the hosting platform.
2. Set `NODE_ENV=production`.
3. Configure the production MongoDB connection.
4. Configure the Google OAuth client ID.
5. Configure SMTP credentials.
6. Configure Cloudinary credentials when profile photo uploads are enabled.
7. Set `CORS_ORIGIN` to the deployed frontend origin.
8. For Vercel, set `BACKEND_API_URL` to the deployed backend origin and leave `VITE_API_URL` empty. For other separate frontend/backend deployments, set `VITE_API_URL` to the deployed backend API origin.
9. Enable HTTPS for production traffic.

---

# 🛡️ Security Notes

RPrep AI is designed to keep sensitive configuration outside the source repository.

Before deployment, verify that:

* `.env` files are ignored by Git.
* No real API keys are present in the repository.
* No database credentials are committed.
* Production secrets are configured through environment variables.
* `CORS_ORIGIN` is restricted to trusted frontend origins.

---

# 📌 Project Status

RPrep AI is currently structured as a full-stack application with a React/Vite frontend and an Express/MongoDB backend, with AI-powered report generation and production deployment configuration.

---

# 👨‍💻 Author

**Atul Kumar**

---

# 📄 License

No license has been specified yet.
