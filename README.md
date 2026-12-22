# ReCut

**ReCut** is a Beauty & Skincare AI advertising creative studio focused on evidence-grounded product understanding, art-directed campaign planning, FLUX image generation, Vietnamese marketing copywriting, Instagram post preview, and verified asset export.

## 1. Project Overview

### Design Generation 3-Step Workflow

1. **Step 1 — Product Intelligence**: Upload 1–10 product reference images, select up to 2 representative images automatically, run managed VLM Product Understanding (`product_intelligence_v2.1` / CELR), and confirm or revise the structured Product Profile.
2. **Step 2 — Adaptive Creative Studio**: Select a creative theme, image count (1–5), aspect ratio (`1:1`), and optional human-presence preferences; generate and review the Bilingual Adaptive Campaign Plan (`adaptive_campaign_planner_v3`) and per-image compiled prompts (`design-image-compiler.v3.1-bilingual`).
3. **Step 3 — Campaign Generation, Marketing Copy, Preview & Export**: Execute confirmed prompts on the FLUX GPU worker, run optional targeted regeneration with provenance-based version comparison (`design-image-compiler.v4-evidence-conditioned`), generate/edit/rewrite Vietnamese marketing copy (`marketing-copy.v2`), inspect the live Instagram Post Preview, and approve/export verified PNG images and UTF-8 `.txt` copy.

> ReCut also retains its legacy Generation pipeline (Product Information → Product Profile → Creative Setup → Creative Angle → Control Script/Storyboard → Controlled Variants) and deterministic Optimizer demo.

### Tech Stack & Architecture

- **Frontend (`src/`)**: React 18, Vite 5, TypeScript, Tailwind CSS, Radix UI, TanStack Query (server state), Zustand (local UI / offline demo).
- **Backend (`server/`)**: Fastify 5 modular monolith, TypeScript, Drizzle ORM, `node-postgres`, Pino, Ajv OpenAPI validation, in-process job orchestrator.
- **Contracts (`contracts/`)**: OpenAPI 3.1 & JSON Schema 2020-12 sources with generated TypeScript types.
- **Database (`database/`)**: PostgreSQL 18 + `pgvector` (49 tables, 13 forward SQL migrations `0000`–`0012`).
- **AI & GPU Worker (`ai/`)**: Managed VLM/LLM adapters, evaluation harnesses, and the `ai/design-worker` Python HTTP facade (`design-worker.v1`) bridging Fastify to ComfyUI/FLUX.

```text
Browser (React/Vite :5173)
  ├── Authenticates via Supabase Auth (JWT) or local dev bearer token
  └── /api/* proxy ──► Fastify Backend (127.0.0.1:3001)
                         ├── Verifies JWT (Supabase JWKS) or RECUT_DEV_TOKEN
                         ├── PostgreSQL (Neon shared-dev OR local Docker Postgres :5432)
                         ├── Cloudinary (private authenticated media; or memory in offline dev/tests)
                         ├── Managed AI Providers (Groq / OpenAI-compatible VLM & LLM via encrypted DB keys)
                         └── HTTPS (host-pinned + Bearer token) ──► Ngrok ──► Python GPU Worker (design-worker.v1) ──► ComfyUI / FLUX
```

---

## 2. Prerequisites

| Tool / Service | Requirement | Notes |
|---|---|---|
| **Node.js & npm** | Node **24 LTS** (CI baseline; verified on **22.14.0+**) | Exact dependencies locked in `package-lock.json` |
| **Git** | Any current version | Required for clone and branch checkout |
| **Docker Desktop** | Required for local Postgres & DB tests | Needed for `npm run db:up`, `npm run db:test` (Testcontainers), and local `k6` runs; not required when using remote Neon only |
| **Python 3** | Python **3.12+** (optional locally) | Only needed if running `ai/design-worker` tests (`ai/design-worker/requirements.in`) or `scripts/performance/export-workload.py`; `uv` is not required |
| **Neon PostgreSQL** | Shared-dev branch or personal branch | Remote PostgreSQL 18 + `pgvector` with SSL |
| **Supabase** | Project URL, anon key, JWT issuer/audience/JWKS | Required when `AUTH_MODE=supabase` |
| **Cloudinary** | Cloud name, API key, API secret | Required when `RECUT_MEDIA_STORAGE=cloudinary`; use `memory` for offline dev without Cloudinary |
| **Managed AI Provider** | Groq / OpenAI-compatible API key + `RECUT_CREDENTIAL_KEY` | Needed for real VLM/LLM calls; obtain shared key from project owner to decrypt existing Neon DB bindings |
| **Google Colab (GPU)** | Colab runtime with GPU (e.g., T4) | Required **only** for real FLUX image generation & targeted image regeneration |

---

<a id="setup-and-run"></a>
## 3. Installation & Environment Setup

Run all commands from the repository root. Examples use PowerShell (adapt `Copy-Item` / `$env:` to `cp` / `export` on macOS/Linux).

```powershell
git clone https://github.com/sangoonthego/recut.git
cd recut
git checkout develop
npm install
```

Create a local `.env` from the template **only if `.env` does not already exist** (never overwrite an existing `.env` or commit it):

```powershell
if (-not (Test-Path -LiteralPath .env)) {
  Copy-Item -LiteralPath .env.example -Destination .env
}
```

### Environment Variables Reference

Use placeholders below. **Never commit secrets or place credentials in `VITE_*` variables.**

| Group | Variable | Example / Placeholder | Required When |
|---|---|---|---|
| **Frontend (Vite)** | `VITE_AUTH_MODE` | `supabase` or `dev` | Always (must match backend `AUTH_MODE`) |
| | `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` | `VITE_AUTH_MODE=supabase` |
| | `VITE_SUPABASE_ANON_KEY` | `<supabase-anon-key>` | `VITE_AUTH_MODE=supabase` |
| | `VITE_RECUT_DESIGN_GENERATION_MODE` | `backend` (or `mock`) | Set `backend` for real API workflow |
| | `VITE_RECUT_DESIGN_WORKSPACE_ENABLED` | `true` | Enables Campaign Workspace UI |
| **Backend Core** | `PORT` | `3001` | Optional (default `3001`) |
| | `AUTH_MODE` | `supabase` or `dev` | **Always required** (empty value fails startup) |
| | `RECUT_DEV_TOKEN` | `<random-token-min-24-chars>` | `AUTH_MODE=dev` (generate: `[guid]::NewGuid().ToString('N')`) |
| **Neon / Postgres** | `DATABASE_URL` | `postgresql://<user>:<pass>@<host>/<db>?sslmode=require` | **Always required** (Neon SSL URL or local `127.0.0.1:5432`) |
| | `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_PORT` | `recut_dev` / `recut` / `<local-pass>` / `5432` | Local Docker Compose Postgres (`compose.yaml`) |
| | `DATABASE_POOL_MAX` / `DATABASE_IDLE_TIMEOUT_MS` / `DATABASE_STATEMENT_TIMEOUT_MS` | `10` / `10000` / `15000` | Optional pool tuning |
| **Supabase Auth** | `SUPABASE_JWT_ISSUER` | `https://<project-ref>.supabase.co/auth/v1` | `AUTH_MODE=supabase` |
| | `SUPABASE_JWT_AUDIENCE` | `authenticated` | `AUTH_MODE=supabase` |
| | `SUPABASE_JWKS_URL` | `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` | Optional (defaults to `<issuer>/.well-known/jwks.json`) |
| | `AUTH_CLOCK_TOLERANCE_SECONDS` | `5` | Optional (`0`–`5`, default `5`) |
| **Cloudinary** | `RECUT_MEDIA_STORAGE` | `cloudinary` or `memory` | **Always required** outside `NODE_ENV=test` |
| | `CLOUDINARY_CLOUD_NAME` | `<cloud-name>` | `RECUT_MEDIA_STORAGE=cloudinary` |
| | `CLOUDINARY_API_KEY` | `<cloudinary-api-key>` | `RECUT_MEDIA_STORAGE=cloudinary` |
| | `CLOUDINARY_API_SECRET` | `<cloudinary-api-secret>` | `RECUT_MEDIA_STORAGE=cloudinary` |
| **Managed AI** | `RECUT_CREDENTIAL_KEY` | `<32-byte-base64-key>` | Required to encrypt/decrypt Admin-managed AI keys in DB |
| | `RECUT_AI_PROVIDER` | `fake` (or `openai`) | Legacy Product Intelligence provider (`fake` for offline) |
| | `GROQ_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY` / `XKIRO_API_KEY` | `<provider-api-key>` | Optional env-level fallback keys (server-side only) |
| **Design Flags** | `RECUT_DESIGN_WORKSPACE_ENABLED` | `true` | Enables `/api/v1/design-campaigns` workspace routes |
| | `RECUT_DEV_DESIGN_ANALYSIS_ONLY` | `false` (or `true`) | Set `true` to restrict dispatcher to `ANALYSIS` jobs only (disables sweeper/image worker) |
| **GPU Worker** | `RECUT_DESIGN_WORKER_MODE` | `http` or `mock` | Default `mock`; set `http` for real FLUX GPU worker |
| | `RECUT_DESIGN_WORKER_URL` | `https://<subdomain>.ngrok-free.app` | Required when `RECUT_DESIGN_WORKER_MODE=http` |
| | `RECUT_DESIGN_WORKER_EXPECTED_HOST` | `<subdomain>.ngrok-free.app` | Required (or `RECUT_DESIGN_WORKER_HOST`); must match URL hostname |
| | `RECUT_DESIGN_WORKER_TOKEN` | `<worker-bearer-token-24-to-512-chars>` | Required when `RECUT_DESIGN_WORKER_MODE=http` |
| | `RECUT_DESIGN_WORKER_ALLOW_LOOPBACK_HTTP` | `true` | Optional; only for local `http://127.0.0.1` worker testing |

### Credentials to Obtain Securely from the Project Owner

For shared-dev full-stack onboarding (real Supabase + Neon + Cloudinary + Managed Groq), obtain these values out-of-band (never via Git or chat logs):

1. Shared-dev Neon `DATABASE_URL` (or request your own Neon branch).
2. Supabase project values (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE`).
3. Cloudinary dev credentials (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`).
4. Existing `RECUT_CREDENTIAL_KEY` (required to decrypt already-provisioned Groq connections in Neon — **never generate a replacement key against shared Neon**).
5. Active `RECUT_DESIGN_WORKER_TOKEN` (and Colab/Drive access for the FLUX model cache) if running real GPU image generation.

---

## 4. Database & Docker Setup

`compose.yaml` defines **only** a local `postgres` service (`pgvector/pgvector:0.8.6-pg18-bookworm` on `127.0.0.1:5432`). It is completely separate from remote **Neon PostgreSQL**.

### Option A — Local Docker PostgreSQL (Recommended for Isolated Dev & Migrations)

1. Start **Docker Desktop** and wait until the Docker engine is ready.
2. Ensure `DATABASE_URL` in `.env` points to `postgresql://recut:<local-pass>@127.0.0.1:5432/recut_dev` (matching `POSTGRES_*`).
3. Start Postgres and apply the 13 reviewed migrations:

```powershell
npm run db:up
docker compose ps
npm run db:migrate
npm run db:inspect
```

Useful local Docker DB commands:

```powershell
npm run db:logs          # Follow local Postgres container logs
npm run db:down          # Stop Compose Postgres (keeps recut_postgres_data volume)
npm run db:reset:local   # Local-only reset (NEVER point DATABASE_URL at Neon)
```

### Option B — Connecting to Remote Neon PostgreSQL

1. Set `DATABASE_URL` in your local `.env` to the Neon branch SSL connection string (`?sslmode=require`).
2. You do **not** need `npm run db:up` for Neon.
3. Inspect read-only connectivity without mutating schema:

```powershell
npm run db:inspect
```

> **Shared-dev safety rule**: Do **not** run `npm run db:migrate`, `npm run db:reset:local`, destructive seeds, or mutation-capable test suites against the shared Neon database without explicit project-owner authorization. See [database/README.md](database/README.md).

### Inspecting Tables & Running Testcontainers Integration Tests

- **Drizzle Studio (read-only inspection)**:
  ```powershell
  node --env-file=.env .\node_modules\drizzle-kit\bin.cjs studio --config=drizzle.config.ts --host=127.0.0.1
  ```
- **Testcontainers PostgreSQL integration tests** (requires Docker Desktop running; spins up disposable containers and never touches Neon or local Compose volumes):
  ```powershell
  npm run db:test
  ```

---

## 5. Start the Frontend & Backend

Open separate terminals from the repository root:

### Terminal 1 — Required Docker Services (Local Postgres Only)

Skip this terminal if using remote Neon (`DATABASE_URL` points to Neon).

```powershell
npm run db:up
docker compose ps
```

### Terminal 2 — Fastify Backend (`http://127.0.0.1:3001`)

```powershell
npm run dev:server
```

> Note: `dev:server` loads `.env` once at startup and does not hot-reload `.env` changes. Restart Terminal 2 after editing `.env` (for example, when updating the Ngrok worker URL). PowerShell `$env:...` variables override `.env` for that terminal session.

### Terminal 3 — Vite Frontend (`http://localhost:5173`)

```powershell
npm run dev -- --strictPort
```

> Always open **`http://localhost:5173`** (not `127.0.0.1:5173`) when using Supabase Auth so browser session storage stays on one consistent origin.

### Startup Verification Checklist

1. **Backend health** (public endpoint — returns HTTP `200`):
   ```powershell
   Invoke-RestMethod -Uri 'http://127.0.0.1:3001/api/v1/health'
   ```
2. **Vite proxy health**:
   ```powershell
   Invoke-RestMethod -Uri 'http://localhost:5173/api/v1/health'
   ```
3. **Frontend UI**: Open [http://localhost:5173](http://localhost:5173) — verify the landing page loads and `/auth` (in Supabase mode) or `/app/design-generation` opens without `503 SERVER_UNAVAILABLE`.

---

## 6. Configure Managed AI Providers

Design Generation resolves its three text/vision AI capabilities from Admin-managed connections stored in PostgreSQL (encrypted with `RECUT_CREDENTIAL_KEY`):

| Capability | Purpose | Typical Binding |
|---|---|---|
| `product_understanding` | Step 1 VLM analysis of 1–2 selected product reference images | Managed Groq VLM (e.g., Llama 4 Scout) |
| `campaign_planner` | Step 2 Bilingual Adaptive Campaign Planner (`adaptive_campaign_planner_v3`) | Managed Groq LLM (e.g., `openai/gpt-oss-120b`) |
| `marketing_content` | Step 3 Vietnamese Marketing Copy & Rewrites (`marketing-copy.v2`) | Managed Groq LLM (e.g., `openai/gpt-oss-20b`) |

### Admin Configuration Routes

Sign in with an admin account and navigate to:

- **`/app/admin/ai/connections`** — Create/manage OpenAI-compatible provider connections (base URL, protocol, encrypted API key), discover models, create model selections, and run connection tests.
- **`/app/admin/ai/providers`** — View provider key health and status.
- **`/app/admin/ai/projects`** — Assign or override per-project / system-default capability bindings (`product_understanding`, `campaign_planner`, `marketing_content`).

> **Important**: On shared Neon, Groq Design connections and default bindings are already provisioned. Set the owner-provided `RECUT_CREDENTIAL_KEY` in `.env` to reuse them. Never overwrite `RECUT_CREDENTIAL_KEY` or rotate stored shared keys without owner approval.

---

## 7. Start the GPU Worker — Google Colab

> **When is the GPU worker needed?**
> Required **only** for **real FLUX image generation** and **targeted image regeneration** in Step 3 (`RECUT_DESIGN_WORKER_MODE=http`). Ordinary FE/BE development, Step 1 Product Understanding, Step 2 Creative Planning, Step 3 Marketing Copy, Instagram Preview, and mock image generation (`RECUT_DESIGN_WORKER_MODE=mock`) work **without** starting Colab.

### Colab Notebook

- **[ReCut FLUX GPU Worker — Google Colab](https://colab.research.google.com/drive/1JcRVbqnwSdNPmOY-Q8DtOUNyVJWfxDPx?authuser=1&hl=vi#scrollTo=dabf2487)**

### Operator Steps (Colab Side — Confirm Cell Order in the Notebook)

*(Note: The external Google Colab notebook cannot be inspected directly from this repository; follow the cell comments in the notebook if cell names differ.)*

1. Open the notebook link above and select a supported GPU runtime (**Runtime → Change runtime type → T4 / GPU**).
2. Mount Google Drive and reuse the existing FLUX / ComfyUI model cache (avoid re-downloading weights if cached).
3. Run the notebook cells in documented order to install dependencies, start **ComfyUI**, start the **`design-worker.v1`** Python HTTP facade (`ai/design-worker/http_api.py`), and start the **Ngrok** HTTPS tunnel.
4. Copy the active Ngrok HTTPS URL (e.g., `https://<random-host>.ngrok-free.app`) and the configured worker bearer token (`24`–`512` characters).

### Connect Fastify Backend (Verified Repository Configuration)

Update `.env` with the active tunnel values:

```dotenv
RECUT_DESIGN_WORKER_MODE=http
RECUT_DESIGN_WORKER_URL=https://<your-ngrok-host>.ngrok-free.app
RECUT_DESIGN_WORKER_EXPECTED_HOST=<your-ngrok-host>.ngrok-free.app
RECUT_DESIGN_WORKER_TOKEN=<worker-bearer-token>
RECUT_DEV_DESIGN_ANALYSIS_ONLY=false
```

Restart the Fastify backend (`Ctrl+C`, then `npm run dev:server`).

### Verify Worker Health & Capabilities (Verified `design-worker.v1` Endpoints)

```powershell
$headers = @{ Authorization = "Bearer <worker-bearer-token>" }
Invoke-RestMethod -Uri "https://<your-ngrok-host>.ngrok-free.app/worker/v1/health" -Headers $headers
Invoke-RestMethod -Uri "https://<your-ngrok-host>.ngrok-free.app/worker/v1/capabilities" -Headers $headers
```

Expected: HTTP `200` with `ready: true` / active `workerEpoch` on `/worker/v1/health`, and supported model profiles/sizes (`1024x1024`) on `/worker/v1/capabilities`.

---

## 8. End-to-End Application Workflow

### Real Backend Mode vs. Mock Mode

| Indicator | Real Backend Mode | Offline Mock / Demo Mode |
|---|---|---|
| Frontend env | `VITE_RECUT_DESIGN_GENERATION_MODE=backend` + `VITE_RECUT_DESIGN_WORKSPACE_ENABLED=true` | Unset or `VITE_RECUT_DESIGN_GENERATION_MODE=mock` |
| Backend worker | `RECUT_DESIGN_WORKER_MODE=http` (real FLUX) or `mock` (simulated PNGs through real Fastify/DB) | No backend calls required |
| Network tab | Calls `/api/v1/design-campaigns/*`, `/api/v1/product-media/*`, `/api/v1/design-jobs/*` | Zero `/api/v1/design-campaigns/*` calls |
| UI badge | Real project/campaign persistence across page reload; `AI · <model>` shown on generated copy | Local browser demo state only |

### Manual E2E Smoke-Test Checklist

1. **Sign in** at `http://localhost:5173/auth` (or proceed directly in `AUTH_MODE=dev`).
2. **Create a Design Generation campaign** at `/app/design-generation` (Step 0 Campaign Workspace).
3. **Enter basic product info & upload 1–10 product reference images** (Cloudinary private upload).
4. **Analyze & confirm the Product Profile** (Step 1: real VLM selects 1–2 representative images → review four-layer Product Intelligence → confirm).
5. **Select a creative theme, image count (1–5), and optional Human Presence**, then click **Lập kế hoạch chiến dịch** (Step 2: real LLM Campaign Planner).
6. **Inspect & confirm compiled prompts** in the Campaign Plan / Prompt Inspector dialog.
7. **Generate images** in Step 3 (`Tạo N ảnh quảng cáo` via real FLUX GPU worker or `mock` worker).
8. **Review generated images** and optionally run **Tạo phiên bản mới** (targeted regeneration) → compare `Ảnh gốc` vs `Phiên bản mới` → explicitly choose the active version.
9. **Generate Vietnamese marketing content** (`Tạo nội dung bằng AI`) → verify headline, caption, CTA, and hashtags.
10. **Edit copy live & run an AI rewrite** (e.g., `Ngắn gọn hơn`) → verify Instagram Post Preview updates live (0 LLM calls on edit) and displays selected image versions across carousel slides.
11. **Explicitly approve & export**: click `Duyệt ảnh` on pending images → download verified PNG images, copy full post text (`Sao chép nội dung`), and export UTF-8 `.txt` (`Xuất nội dung (.txt)`). Reload the page to confirm full persistence.

---

<a id="validate"></a>
## 9. Testing & Quality Checks

### Automated Mock / Offline Checks (Zero External AI or GPU Calls)

```powershell
npm run typecheck          # TypeScript check (frontend + backend/foundation)
npm run lint               # ESLint across repository
npm run test               # Backend & domain Node tests (tests/*.test.ts)
npm run test:frontend      # Frontend Vitest suite (tests/frontend/**)
npm run contracts:validate # Validate OpenAPI & JSON Schema contracts
npm run contracts:check    # Verify frozen contract digests & generated type drift
npm run boundaries:check   # Verify FE / BE / AI layer boundaries
npm run ai:check           # Deterministic AI capability smoke check (simulation only)
npm run docs:check         # Documentation governance & link checks
npm run build              # Production typecheck + Vite bundle (dist/)
```

### PostgreSQL Integration, Playwright E2E & Performance Checks

```powershell
npm run db:test            # Testcontainers PostgreSQL integration tests (requires Docker Desktop)
npm run test:e2e           # Production build + Playwright test suite (playwright.config.ts)
```

- **Local k6 performance testing** (optional; requires Docker Desktop and a local `k6` binary; Grafana is not configured in this repository):
  ```powershell
  node --import tsx scripts/performance/run.mts inspect <scenarioId> <absolute-path-to-k6>
  ```
- **Real provider & GPU E2E**: Executed manually through the live web application (Section 8) or dedicated live harnesses with explicit owner authorization and bounded AI/GPU budgets; automated `npm run test`, `npm run test:frontend`, and `npm run db:test` use deterministic mock/fake adapters.

---

## 10. Troubleshooting

| Issue | Likely Cause | Fix |
|---|---|---|
| **Frontend cannot connect to backend (`503 SERVER_UNAVAILABLE`)** | Fastify not running on `127.0.0.1:3001` or `PORT` mismatch | Start `npm run dev:server`, verify `GET http://127.0.0.1:3001/api/v1/health`, and check `vite.config.ts` proxy target (`3001`) |
| **Missing environment variable at startup** | Required `.env` key unset (`AUTH_MODE`, `DATABASE_URL`, `RECUT_MEDIA_STORAGE`, `RECUT_DEV_TOKEN`) | Check exact spelling in `.env`, clear stale PowerShell `$env:*` overrides, and restart `npm run dev:server` |
| **Neon connection failure / timeout** | Missing `?sslmode=require`, wrong password encoding, or sleeping Neon compute | Verify Neon `DATABASE_URL` SSL parameters, URL-encode special characters in password, and test with `npm run db:inspect` |
| **Docker Desktop unavailable** | Docker engine stopped (`npipe` / container runtime error) | Start Docker Desktop before running `npm run db:up` or `npm run db:test`; not needed if using remote Neon only |
| **Supabase authentication fails (`401` / login loop)** | Origin mismatch (`127.0.0.1` vs `localhost`), missing `SUPABASE_JWT_*`, or system clock skew (`> 5s`) | Use `http://localhost:5173` (`--strictPort`), match `AUTH_MODE=supabase` & `VITE_AUTH_MODE=supabase`, and sync OS clock |
| **Cloudinary configuration error (`503 STORAGE_UNAVAILABLE` or startup throw)** | `RECUT_MEDIA_STORAGE=cloudinary` missing one of `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Supply all three Cloudinary variables or set `RECUT_MEDIA_STORAGE=memory` for offline local development |
| **Managed AI provider rate limit (`429`) or decryption error** | Groq rate/quota limit hit, or missing/mismatched `RECUT_CREDENTIAL_KEY` | Wait for retry window; confirm `RECUT_CREDENTIAL_KEY` matches the key used to store DB credentials (do not regenerate on shared Neon) |
| **Ngrok tunnel offline or expired (`502` / host mismatch)** | Free Ngrok URL changed after Colab restart, or `RECUT_DESIGN_WORKER_EXPECTED_HOST` differs from URL host | Update **both** `RECUT_DESIGN_WORKER_URL` and `RECUT_DESIGN_WORKER_EXPECTED_HOST` in `.env` and restart `npm run dev:server` |
| **GPU worker unavailable (`DESIGN_WORKER_UNAVAILABLE` / `503`)** | Colab disconnected, ComfyUI still loading, or wrong `RECUT_DESIGN_WORKER_TOKEN` | Verify `GET <worker-url>/worker/v1/health` with `Authorization: Bearer <token>`; ensure `RECUT_DESIGN_WORKER_MODE=http` |
| **Model cache missing on Colab** | Google Drive not mounted or model file checksum/path mismatch (`DESIGN_MODEL_HASH` / `DESIGN_MODEL_SIZE`) | Remount Google Drive in Colab and verify cached `.safetensors` files in `diffusion_models/`, `text_encoders/`, `vae/` |
| **Real generation / workspace disabled by feature flags** | Missing `VITE_RECUT_DESIGN_GENERATION_MODE=backend`, `RECUT_DESIGN_WORKSPACE_ENABLED=true`, or `RECUT_DEV_DESIGN_ANALYSIS_ONLY=true` | Set `VITE_RECUT_DESIGN_GENERATION_MODE=backend`, `VITE_RECUT_DESIGN_WORKSPACE_ENABLED=true`, `RECUT_DESIGN_WORKSPACE_ENABLED=true`, and `RECUT_DEV_DESIGN_ANALYSIS_ONLY=false`, then restart both servers |

---

## Canonical Documentation

- [AGENTS.md](AGENTS.md#context-routes) — Repository authority and context router
- [Architecture](docs/architecture/app-architecture.md) — Module boundaries and path ownership
- [Technology Stack](docs/engineering/tech-stack.md) — Stack decisions and runtime details
- [Pipeline Contract](docs/product/pipeline-contract.md) — Product workflow invariants
- [Database Guide](database/README.md) — Schema hierarchy, migrations, and Neon shared-dev safety
- [Backend Guide](server/README.md) · [AI Guide](ai/README.md) · [Contracts Guide](contracts/README.md)
- [CI Quality Gates](.github/workflows/quality.yml)
