# EduCRM

Zero-exfiltration, DPDP-ready omnichannel admissions CRM built for Indian higher education, online-degree agencies, EdTech inside-sales floors, study-abroad consultancies, and regional coaching centres.

> **Synthetic demo data only:** All leads, phone numbers, emails, and documents in the live demo are synthetic (`900000xxxx` / `*.demo@*`). Do not enter real student PII until PostgreSQL and API compute run in an India region (for example, `ap-south-1`).

## Try it live (no setup required)

Open the hosted app and explore the entire platform directly in your browser:

1. **Open [educrm.vinyas-devarmane5.workers.dev/login](https://educrm.vinyas-devarmane5.workers.dev/login)**
   *(If the backend was asleep on Render Free, the first request may take up to ~75 s — the UI shows a waking banner automatically.)*
2. **Pick any demo account** from the **Account** dropdown (or enter its email from the table below). To unlock **every screen**, pick **Admin / DPO** (`arjun.verma@educrm.local`) or **Manager** (`meera.deshmukh@educrm.local`).
3. **Enter that role's demo password** from the [Demo credentials](#demo-credentials) table below and click **Sign in**.
   *Note: Leave **Email & Password** selected unless you specifically want to test optional WebAuthn passkeys.*

| Resource | Live Link | Notes |
| :--- | :--- | :--- |
| **Web App (Sign In)** | [educrm.vinyas-devarmane5.workers.dev/login](https://educrm.vinyas-devarmane5.workers.dev/login) | Cloudflare Workers Static Assets + same-origin `/api/*` proxy |
| **Public Walk-In QR Form** | [educrm.vinyas-devarmane5.workers.dev/walk-in](https://educrm.vinyas-devarmane5.workers.dev/walk-in) | Works immediately with no login (mobile-first DPDP Rule 3 check-in) |
| **API Base URL** | [educrm-api-ckca.onrender.com](https://educrm-api-ckca.onrender.com) | Render Free (Singapore) |
| **API Health (Live)** | [educrm-api-ckca.onrender.com/health/live](https://educrm-api-ckca.onrender.com/health/live) | Instant `200 OK` without waking PostgreSQL |
| **API Readiness (DB)** | [educrm-api-ckca.onrender.com/health/ready](https://educrm-api-ckca.onrender.com/health/ready) | Checks PostgreSQL connectivity (`SELECT 1`) |
| **GitHub Repository** | [github.com/VINYASGM/educrm](https://github.com/VINYASGM/educrm) | Source code & deployment configs |

## What EduCRM does

- **Zero-exfiltration containment:** Student phones, emails, and government IDs (Aadhaar/PAN/APAAR) stay encrypted server-side in PostgreSQL (`AES-256-GCM` + `HMAC-SHA256` blind indexes). Browsers only receive masked values (`+91 ••••••4821`) and opaque lead tokens (`tok_8f2a9c`). Bulk exports are blocked and audited.
- **Unified 7-channel admissions workspace:** Brings Voice (WebRTC softphone mock), WhatsApp Cloud API (24 h CSW countdown + template recovery), DLT SMS (GSM-7/Unicode segment counter), Email, Web Chat, Browser Video, and Walk-In Desk QR into one chronological student/household timeline.
- **DPDP & TRAI guardrails:** Fail-closed outbound consent checks (blocks Call/Video/Messaging when `optedOut` or missing `enquiry` consent while keeping Internal Notes available), Rule 8(3) quarantine ledger, minor (`<18`) flags, hashed suppression blocklist, and calling-window checks (`09:00`–`21:00` IST).
- **Tamper-evident audit trail:** Append-only PostgreSQL `audit_log` protected by hash chaining, triggers that reject `UPDATE`/`DELETE` (`SQLSTATE 42501`), and `REVOKED` mutation grants on the runtime DB role (`educrm_app`).
- **Role-based views & Liquid Glass UI:** Adaptive Light/Dark glassmorphic interface with reduced-motion and reduced-transparency accessibility fallbacks across Counsellor, Team Lead, Manager, and Admin/DPO workflows.

## Demo credentials

Use any account below on the [live sign-in page](https://educrm.vinyas-devarmane5.workers.dev/login). These are **synthetic demo-only credentials** for the sandbox dataset (`isDemoData: true`, zero real student PII).

| Role | Name (UI / DB) | Work Email | Demo Password | User Code | Pod / Desk | Accessible Routes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Admin / DPO** | Arjun Verma | `arjun.verma@educrm.local` | `EduCRM-DPO!26` | `usr_arjun` | — / `BLR-SEC-01` | **All routes** (`/queue`, `/inbox`, `/pipeline`, `/calendar`, `/analytics`, `/security`, `/walk-in`) |
| **Manager** | Meera Deshmukh (UI) / Anjali Menon (DB)¹ | `meera.deshmukh@educrm.local` or `anjali.menon@educrm.local` | `EduCRM-Manager!26` | `usr_manager` | — / `BLR-MGR-01` | **All routes** (`/queue`, `/inbox`, `/pipeline`, `/calendar`, `/analytics`, `/security`, `/walk-in`) |
| **Team Lead** | Vikram Nair | `vikram.nair@educrm.local` | `EduCRM-Lead!26` | `usr_vikram` | Pod A / `BLR-LEAD-02` | `/queue`, `/inbox`, `/pipeline`, `/calendar`, `/analytics`, `/walk-in` |
| **Counsellor** | Riya Sharma | `riya.sharma@educrm.local` | `EduCRM-Counsellor!26` | `usr_riya` | Pod A / `BLR-DESK-14` | `/queue`, `/inbox`, `/pipeline`, `/calendar`, `/walk-in` |
| **Counsellor** | Kavya Iyer | `kavya.iyer@educrm.local` | `EduCRM-Counsellor!26` | `usr_kavya` | Pod A / `BLR-DESK-08` | `/queue`, `/inbox`, `/pipeline`, `/calendar`, `/walk-in` |
| **Counsellor** | Devika Menon | `devika.menon@educrm.local` | `EduCRM-Counsellor!26` | `usr_dev` | Pod A / `BLR-DESK-11` | `/queue`, `/inbox`, `/pipeline`, `/calendar`, `/walk-in` |
| **Counsellor** | Samarth Rao | `samarth.rao@educrm.local` | `EduCRM-Counsellor!26` | `usr_samarth` | Pod A / `BLR-DESK-12` | `/queue`, `/inbox`, `/pipeline`, `/calendar`, `/walk-in` |

¹ Both `meera.deshmukh@educrm.local` and `anjali.menon@educrm.local` map to `usr_manager` in `backend/src/modules/auth/passwordAuth.ts`.

### Server env vars backing these passwords (for operators)

The backend never hardcodes passwords — it fails closed (`403 password-login-disabled`) unless configured via environment variables on Render `educrm-api` (or `backend/.env` locally):

```env
LOGIN_PASSWORD_COUNSELLOR=EduCRM-Counsellor!26
LOGIN_PASSWORD_TEAM_LEAD=EduCRM-Lead!26
LOGIN_PASSWORD_MANAGER=EduCRM-Manager!26
LOGIN_PASSWORD_DPO=EduCRM-DPO!26

# Optional WebAuthn passkey bootstrap (first passkey only per account; min 24 chars)
PASSKEY_BOOTSTRAP_TOKEN=educrm-demo-passkey-bootstrap-2026
ALLOW_SYNCED_PASSKEYS=true
WEBAUTHN_RP_ID=educrm.vinyas-devarmane5.workers.dev
WEBAUTHN_ORIGIN=https://educrm.vinyas-devarmane5.workers.dev
```

Each `LOGIN_PASSWORD_*` variable also accepts a precomputed `scrypt:<salt>:<hash>` digest instead of plaintext, and `LOGIN_PASSWORD` / `LOGIN_PASSWORD_HASH` still work as a shared fallback for any role without its own override.

- **Optional Passkeys (`Passkey (Optional)` tab):** Real WebAuthn passkeys are bound to the **individual visitor's device** (Windows Hello, Touch ID, Chrome Profile, or YubiKey) and cannot be shared in a README.
  - **Recommended for visitors:** Sign in with **Email & Password** above (works on every browser and device).
  - **To test Passkey enrolment:** Switch to **Passkey (Optional)** → **First time on this account? Enrol initial passkey**, enter a workstation label + bootstrap token `educrm-demo-passkey-bootstrap-2026` (works only once per account while it has zero active passkeys — after that, additional passkeys are enrolled after signing in under [`/security?tab=devices`](https://educrm.vinyas-devarmane5.workers.dev/security?tab=devices)).
  - **Warning:** If one visitor bootstraps a passkey on a shared demo account, that passkey stays bound to their device; everyone else should continue using **Email & Password**.
- **Generate an `scrypt` password hash (optional):**
  ```powershell
  cd backend
  npx tsx -e "import { hashPassword } from './src/modules/auth/passwordAuth.js'; console.log(hashPassword('YourStrongDemoPassword'));"
  ```

### Feature tour: where to click to see everything

| Live Route | Roles Allowed | What to Explore |
| :--- | :--- | :--- |
| [`/login`](https://educrm.vinyas-devarmane5.workers.dev/login) | Public | Email & Password or optional Passkey sign-in, first-time passkey bootstrap drawer, Light/Dark theme toggle |
| [`/queue`](https://educrm.vinyas-devarmane5.workers.dev/queue) | All roles | Tri-pane Focus Queue (SLA & WhatsApp `<2 h` priority filters), unified 7-channel timeline, contextual composer (WA 24 h CSW + template recovery, DLT SMS counter, amber Internal Note), right inspector (masked contact, Blind Add Alt #, DPDP consent badges, household links, approved fee vault, watermarked doc preview), floating softphone bar & 2-click post-call disposition drawer with 10 s Undo |
| [`/inbox`](https://educrm.vinyas-devarmane5.workers.dev/inbox) | All roles | Omnichannel inbox view sharing the tri-pane workspace |
| [`/pipeline`](https://educrm.vinyas-devarmane5.workers.dev/pipeline) | All roles | Dual-view Pipeline: fast Action Table (default) + toggleable Kanban Board |
| [`/calendar`](https://educrm.vinyas-devarmane5.workers.dev/calendar) | All roles | Callback schedule, video slots, Walk-In QR launcher, and leave buddy-coverage UI |
| [`/analytics`](https://educrm.vinyas-devarmane5.workers.dev/analytics) | `team_lead`, `manager`, `dpo` | Live Floor Pulse, 48 h Stuck-Lead Radar, and source-to-enrolment CPA funnel |
| [`/security?tab=audit`](https://educrm.vinyas-devarmane5.workers.dev/security?tab=audit) | `manager`, `dpo` | **Append-Only Audit Log** explorer |
| [`/security?tab=devices`](https://educrm.vinyas-devarmane5.workers.dev/security?tab=devices) | `manager`, `dpo` | Device & IP Registry, Passkey enrolment, and 4 h Emergency Failover Pass |
| [`/security?tab=dpdp`](https://educrm.vinyas-devarmane5.workers.dev/security?tab=dpdp) | `manager`, `dpo` | DPDP Rule 8(3) quarantine & erasure ledger |
| [`/security?tab=ueba`](https://educrm.vinyas-devarmane5.workers.dev/security?tab=ueba) | `manager`, `dpo` | UEBA view-velocity scraping radar |
| [`/walk-in`](https://educrm.vinyas-devarmane5.workers.dev/walk-in) | Public (no login) | Mobile-first Walk-In Desk QR check-in form (`320–390 px`), multilingual DPDP Rule 3 notice, offline write-only queue |

> **Best single account to view everything:** Sign in as **Admin / DPO** (`arjun.verma@educrm.local`) or **Manager** (`meera.deshmukh@educrm.local`). Note that counsellors only see assigned/scoped leads in Live Mode, while managers/DPOs also unlock `/analytics` and all four `/security` tabs.

### Highlighted synthetic seed leads

All 9 seeded leads use synthetic `900000xxxx` numbers and `*.demo@*` emails:

| Token | Student | Interesting State to Inspect |
| :--- | :--- | :--- |
| `tok_8f2a9c` | Aarav Kulkarni | Household co-signer (Rajesh Kulkarni), alternate contact, masked APAAR ID, docs checklist |
| `tok_3d71be` | Ananya Nair | Missed call, **under-18 minor flag** (Rule 10 parental consent contact) |
| `tok_9c44df` | प्रिया देशमुख (Priya Deshmukh) | Hindi/Devanagari display name, **SLA breached**, **expired WA 24 h CSW** (shows template recovery) |
| `tok_5a10ef` | Karthik Subramanian | Tamil language lead, `application_started`, pending fee receipt |
| `tok_1b82aa` | Siddharth Rao | Walk-In QR lead, `docs_verified` |
| `tok_6f09cc` | Megha Chatterjee | SLA breached, expired WA 24 h CSW, `recording: false` |
| `tok_4e55bb` | Rohan Malhotra | `fee_applied` via Website Chat & Video |
| `tok_7a31dd` | Nikhil Verma | `enrolled` confirmation state |
| `tok_2c90ee` | Venkatraman Iyer | **DPDP opted-out & quarantined** (outbound contact blocked; Internal Notes still allowed) |

## Run locally (optional — for developers)

Most visitors should use the [live link above](#try-it-live-no-setup-required). Use the options below only if you are developing or contributing locally.

### Prerequisites

- **Node.js 22+** (`engines: >=22` in `backend/package.json`)
- **npm** (comes with Node.js)
- **Docker Desktop** (optional — only needed to run PostgreSQL 16 locally for Live Mode)

### Option 1: Frontend-only Mock Mode (no DB or password)

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`, pick any role on `/login`, and click **Sign in with Passkey** (simulated; you can switch roles anytime from the top-right User Menu).

### Option 2: Full-stack Live Mode (local PostgreSQL 16)

1. **Start PostgreSQL 16** from the repository root (binds `127.0.0.1:5432`, user/pass/db `educrm`):
   ```powershell
   docker compose up -d
   ```

2. **Install dependencies and create `backend/.env`:**
   ```powershell
   cd backend
   npm install
   Copy-Item .env.example .env
   ```
   *(On macOS/Linux, use `cp .env.example .env`.)*

3. **Generate required cryptographic keys** and update `backend/.env`:
   ```powershell
   node -e "console.log('PII_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('base64'))"
   node -e "console.log('BLIND_INDEX_HMAC_KEY=' + require('crypto').randomBytes(32).toString('base64'))"
   node -e "console.log('SESSION_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
   node -e "console.log('WEBHOOK_SIGNING_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
   ```
   Also set in `backend/.env`:
   - `DATABASE_URL=postgresql://educrm:educrm@127.0.0.1:5432/educrm`
   - `DIRECT_URL=postgresql://educrm:educrm@127.0.0.1:5432/educrm`
   - `LOGIN_PASSWORD=YourLocalDemoPassword` *(at least 8 characters; required for Email & Password sign-in)*
   - *(Optional)* `PASSKEY_BOOTSTRAP_TOKEN=<at-least-24-random-chars>` if testing first-time WebAuthn passkey bootstrap

4. **Apply migrations (including RLS policies) and seed demo data:**
   ```powershell
   npm run db:migrate
   npm run db:seed
   ```
   Running `npm run db:seed` twice is idempotent and will not duplicate rows.

5. **Start the backend API (`http://127.0.0.1:4000`):**
   ```powershell
   npm run dev
   ```
   Verify health in another terminal:
   ```powershell
   Invoke-RestMethod http://127.0.0.1:4000/health/ready
   ```

6. **Start the frontend in Live Mode (`http://localhost:5173`):**
   Vite automatically proxies `/api` requests to `http://127.0.0.1:4000` (`frontend/vite.config.ts`).

   PowerShell:
   ```powershell
   cd frontend
   npm install
   $env:VITE_API_MODE="live"; npm run dev
   ```

   macOS/Linux (bash/zsh):
   ```bash
   cd frontend
   npm install
   VITE_API_MODE=live npm run dev
   ```

   > **Note:** In `frontend/vite.config.ts`, `npm run dev` defaults to `VITE_API_MODE=mock`, while production builds (`npm run build`) default to `VITE_API_MODE=live`.

## Architecture

```mermaid
flowchart LR
    Browser["Browser UI (React 19 + Vite)"] --> Proxy["Same-Origin /api Proxy"]
    Proxy --> Gate["Auth + IP/Passkey + CSRF"]
    Gate --> API["Fastify 5 API (Node 22)"]
    API --> Mask["PII Masker & Token Resolver"]
    Mask --> DB["PostgreSQL 16 (RLS + Vault)"]
    Mask --> Audit["Append-Only Audit Log"]
    Mask --> DPDP["DPDP Consent & Quarantine"]
    Mask --> Channels["7-Channel Mock/Live Adapters"]
```

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, React Router 7, `@simplewebauthn/browser`, `lucide-react`.
- **Backend:** Node.js 22+, Fastify 5, TypeScript, Drizzle ORM, PostgreSQL 16 (Row-Level Security via `app.tenant_id`), Zod, Pino (with PII/secret redaction), `@simplewebauthn/server`.
- **Edge & Deployment:** Cloudflare Workers Static Assets (`wrangler.jsonc`, `frontend/worker/index.ts`, `frontend/functions/api/[[path]].ts`), Render (`render.yaml`), Neon PostgreSQL 16 (`ap-southeast-1` synthetic demo only).

See [Architecture.md](Architecture.md) and [docs/deploy-option1.md](docs/deploy-option1.md) for full details.

## Repository layout

| Path | Purpose |
| :--- | :--- |
| [`frontend/`](frontend/) | React 19 + Vite admissions workspace (see [`frontend/README.md`](frontend/README.md)) |
| [`backend/`](backend/) | Fastify 5 + Drizzle + PostgreSQL 16 API (see [`backend/README.md`](backend/README.md)) |
| [`docs/`](docs/) | Deployment runbook (`deploy-option1.md`), ADRs (`adr/`), security notes, architecture vault |
| `docker-compose.yml` | Local PostgreSQL 16 container (`127.0.0.1:5432`) |
| `render.yaml` | Render Web Service blueprint for `educrm-api` |
| `wrangler.jsonc` | Cloudflare Workers Static Assets + `/api/*` worker routing |
| `.antigravity/` / `.agents/` | Workspace hooks, guardrails, skills, and AST dependency graph |

## Key environment variables

Full annotated template: [`backend/.env.example`](backend/.env.example) and [`render.yaml`](render.yaml).

| Variable | Where | Default / Requirement | Purpose |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | Backend | Required (`postgres://`) | Pooled PostgreSQL runtime URL (use `educrm_app` with `NOBYPASSRLS` in prod) |
| `DIRECT_URL` | Backend | Optional | Unpooled URL used by `db:migrate` and `db:seed` |
| `PII_ENCRYPTION_KEY` | Backend | Required (32-byte base64) | AES-256-GCM encryption key for `pii_vault` |
| `BLIND_INDEX_HMAC_KEY` | Backend | Required (≥32-byte base64) | HMAC-SHA256 key for deterministic deduplication & suppression |
| `SESSION_SECRET` | Backend | Required (≥32 chars) | Derives deterministic per-session CSRF tokens |
| `WEBHOOK_SIGNING_SECRET` | Backend | Required (≥32 chars) | Verifies inbound lead & channel webhooks |
| `DEFAULT_TENANT_ID` | Backend | Required (UUID) | Seeded demo tenant uses `00000000-0000-4000-8000-000000000001` |
| `LOGIN_PASSWORD` / `LOGIN_PASSWORD_HASH` | Backend | Optional (min 8 chars / `scrypt:...`) | Shared fallback password/digest for `POST /api/v1/auth/login` |
| `LOGIN_PASSWORD_COUNSELLOR` / `_TEAM_LEAD` / `_MANAGER` / `_DPO` | Backend | Optional (min 8 chars or `scrypt:...`) | Per-role password or `scrypt` digest overriding the shared fallback |
| `PASSKEY_BOOTSTRAP_TOKEN` | Backend | Optional (min 24 chars) | One-time first-passkey enrolment when a user has zero active passkeys |
| `ALLOW_SYNCED_PASSKEYS` | Backend | `false` (`true` in `render.yaml`) | Controls whether cloud-synced passkeys are permitted |
| `DEMO_MODE` / `ALLOW_DEMO_ROLE_SWITCH` | Backend | `true` / `false` (`false` in prod) | Production startup rejects `ALLOW_DEMO_ROLE_SWITCH=true` |
| `OFFICE_IP_ALLOWLIST` | Backend | `0.0.0.0/0` | Comma-separated IPv4/IPv6 addresses or CIDRs |
| `CORS_ORIGIN` / `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN` | Backend | `http://localhost:5173` / `localhost` | Origin & WebAuthn relying-party bindings |
| `CHANNEL_MODE` | Backend | `mock` | `mock` (sandbox adapters) or `live` |
| `TRAI_CALL_WINDOW_START` / `END` | Backend | `09:00` / `21:00` | IST calling-hour guardrail (`HH:MM`) |
| `VITE_API_MODE` | Frontend build | `mock` in dev, `live` in prod build | Switches frontend between local fixtures and live API |
| `BACKEND_ORIGIN` | Cloudflare Worker | Set in `wrangler.jsonc` | Upstream API origin proxied for `/api/*` |

## API overview

All errors follow **RFC 9457** (`application/problem+json`). Mutating endpoints enforce CSRF tokens and support `Idempotency-Key` replay where applicable.

| Area | Key Endpoints |
| :--- | :--- |
| **Health** | `GET /health/live`, `GET /health/ready` |
| **Auth & Devices** | `POST /api/v1/auth/login`, `GET /api/v1/auth/session`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/webauthn/{register,login,bootstrap}/{options,verify}`, `POST /api/v1/auth/demo-role` (disabled in prod), `GET /api/v1/security/devices`, `POST /api/v1/security/failover/{request,:id/approve,:id/end}`, `POST /api/v1/admin/users/:id/offboard` |
| **Leads & Timeline** | `GET /api/v1/leads`, `GET /api/v1/leads/:token`, `PATCH /api/v1/leads/:token/stage`, `POST /api/v1/leads/:token/alternate-contacts`, `POST /api/v1/leads/:token/reassign`, `GET /api/v1/leads/:token/events`, `GET/POST /api/v1/leads/export` (blocked & audited) |
| **Messaging & Voice** | `POST /api/v1/leads/:token/messages`, `POST /api/v1/leads/:token/calls/{start,end}`, `POST/DELETE /api/v1/leads/:token/dispositions`, `GET /api/v1/leads/:token/docs/:docId/preview`, `GET /api/v1/leads/:token/events/:eventId/audio`, `GET /api/v1/templates/{whatsapp,dlt}` |
| **Walk-In & Webhooks** | `POST /api/v1/walk-in`, `POST /api/v1/walk-in/batch`, `POST /api/v1/webhooks/leads/:source`, `POST /api/v1/webhooks/channels/:provider` |
| **DPDP & Audit** | `POST /api/v1/leads/:token/consent/opt-out`, `GET /api/v1/security/dpdp`, `POST /api/v1/security/dpdp/requests/:token/erasure`, `GET /api/v1/security/audit`, `GET /api/v1/security/audit/verify`, `GET /api/v1/security/ueba`, `POST /api/v1/security/ueba/:id/freeze` |
| **Analytics, Calendar & Stream** | `GET /api/v1/analytics/{pulse,cpa,stuck}`, `GET/POST /api/v1/calendar`, `GET /api/v1/stream` (SSE), `POST /api/v1/admin/jobs/run` |

## Testing & checks

Run checks per package:

```powershell
# Backend (unit/API tests; db.integration.test.ts requires TEST_DATABASE_URL)
cd backend
npm run typecheck
npm run build
npx vitest run --exclude tests/db.integration.test.ts

# Frontend
cd ../frontend
npm run typecheck
npm run lint:ui
npm test
npm run build

# Root workspace guardrails & skills
cd ..
npm test
npm run audit:skills
```

## Documentation index

- **Product & Technical Specs:** [PRD.md](PRD.md) · [TRD.md](TRD.md) · [Architecture.md](Architecture.md) · [DESIGN.md](DESIGN.md)
- **Progress & Context:** [ToDo.md](ToDo.md) · [State.md](State.md) · [context.md](context.md)
- **Deployment & Decisions:** [docs/deploy-option1.md](docs/deploy-option1.md) · [docs/adr/README.md](docs/adr/README.md)
- **Package Guides:** [backend/README.md](backend/README.md) · [frontend/README.md](frontend/README.md)
