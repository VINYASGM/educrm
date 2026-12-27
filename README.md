# EduCRM

Zero-exfiltration, DPDP-ready omnichannel admissions CRM for Indian education teams — masked student PII, unified 7-channel timeline, and append-only audit logging.

> **Synthetic demo data only.** Do not enter real student PII until compute and storage run in an India region.

## Try it live

Open **[educrm.vinyas-devarmane5.workers.dev/login](https://educrm.vinyas-devarmane5.workers.dev/login)** and sign in with any account below.

> **Heads up — cold start (~30 s):** The API runs on Render's free tier. If it has been idle, the first request may take **~30 seconds** to wake up (the app shows a waking banner automatically).

- **Public Walk-In QR form (no login):** [educrm.vinyas-devarmane5.workers.dev/walk-in](https://educrm.vinyas-devarmane5.workers.dev/walk-in)
- **API health check:** [educrm-api-ckca.onrender.com/health/live](https://educrm-api-ckca.onrender.com/health/live) · [Readiness](https://educrm-api-ckca.onrender.com/health/ready)

## Demo credentials

Use the **Email & Password** tab on the login page. To see **every screen**, pick **Admin / DPO** or **Manager**.

| Role | Email | Password | Access |
| :--- | :--- | :--- | :--- |
| **Admin / DPO** | `arjun.verma@educrm.local` | `EduCRM-DPO!26` | Everything (incl. Analytics & Security/Audit/DPDP/UEBA) |
| **Manager** | `meera.deshmukh@educrm.local` *(or `anjali.menon@educrm.local`)* | `EduCRM-Manager!26` | Everything (incl. Analytics & Security/Audit/DPDP/UEBA) |
| **Team Lead** | `vikram.nair@educrm.local` | `EduCRM-Lead!26` | Queue, Inbox, Pipeline, Calendar, Analytics |
| **Counsellor** | `riya.sharma@educrm.local` *(also `kavya.iyer`, `devika.menon`, `samarth.rao` `@educrm.local`)* | `EduCRM-Counsellor!26` | Queue, Inbox, Pipeline, Calendar |

> **Passkeys (optional):** WebAuthn passkeys are bound to your individual device, so use **Email & Password** above for shared access. To test passkey enrolment, switch to **Passkey (Optional)** → *First time on this account?* and use bootstrap token `educrm-demo-passkey-bootstrap-2026` *(works once per account while it has zero active passkeys)*.

## What to explore

| Live Page | What's Inside |
| :--- | :--- |
| [`/queue`](https://educrm.vinyas-devarmane5.workers.dev/queue) · [`/inbox`](https://educrm.vinyas-devarmane5.workers.dev/inbox) | Focus Queue (SLA & WhatsApp `<2 h` alerts), 7-channel timeline, composer, masked inspector, softphone & 2-click disposition |
| [`/pipeline`](https://educrm.vinyas-devarmane5.workers.dev/pipeline) | Action Table & toggleable Kanban Board |
| [`/calendar`](https://educrm.vinyas-devarmane5.workers.dev/calendar) | Callbacks, video slots, QR launcher & buddy coverage |
| [`/analytics`](https://educrm.vinyas-devarmane5.workers.dev/analytics) | Floor Pulse, 48 h Stuck-Lead Radar & CPA funnel *(Lead/Manager/DPO)* |
| [`/security`](https://educrm.vinyas-devarmane5.workers.dev/security?tab=audit) | [Audit Log](https://educrm.vinyas-devarmane5.workers.dev/security?tab=audit) · [Devices & Passkeys](https://educrm.vinyas-devarmane5.workers.dev/security?tab=devices) · [DPDP Ledger](https://educrm.vinyas-devarmane5.workers.dev/security?tab=dpdp) · [UEBA Radar](https://educrm.vinyas-devarmane5.workers.dev/security?tab=ueba) *(Manager/DPO)* |
| [`/walk-in`](https://educrm.vinyas-devarmane5.workers.dev/walk-in) | Mobile Walk-In QR check-in with DPDP notice *(no login)* |

## Run locally (optional)

<details>
<summary>Frontend-only Mock Mode (no DB or backend needed)</summary>

```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`, pick any role on `/login`, and click **Sign in with Passkey** (simulated).
</details>

<details>
<summary>Full-stack Live Mode (PostgreSQL 16 + Fastify + Vite)</summary>

1. Start Postgres: `docker compose up -d`
2. Configure backend: `cd backend; npm install; Copy-Item .env.example .env` — fill in generated keys (`PII_ENCRYPTION_KEY`, `BLIND_INDEX_HMAC_KEY`, `SESSION_SECRET`, `WEBHOOK_SIGNING_SECRET`) and the `LOGIN_PASSWORD_*` vars above (see [`backend/.env.example`](backend/.env.example)).
3. Migrate & seed: `npm run db:migrate; npm run db:seed`
4. Start API: `npm run dev` (`http://127.0.0.1:4000`)
5. Start UI in another terminal:
   - PowerShell: `cd frontend; npm install; $env:VITE_API_MODE="live"; npm run dev`
   - macOS/Linux: `cd frontend && npm install && VITE_API_MODE=live npm run dev`
</details>

## Tech stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, `@simplewebauthn/browser` — Cloudflare Workers Static Assets
- **Backend:** Node.js 22, Fastify 5, Drizzle ORM, PostgreSQL 16 (RLS + `AES-256-GCM` PII vault), `@simplewebauthn/server` — Render + Neon

## Docs

[Tech Stack & UML](tech-stack/README.md) · [PRD.md](PRD.md) · [TRD.md](TRD.md) · [Architecture.md](Architecture.md) · [DESIGN.md](DESIGN.md) · [ToDo.md](ToDo.md) · [State.md](State.md) · [context.md](context.md) · [Deployment Runbook](docs/deploy-option1.md) · [ADRs](docs/adr/) · [Backend](backend/README.md) · [Frontend](frontend/README.md)
