# EduCRM Tech Stack Overview

EduCRM is a **zero-exfiltration, DPDP-ready admissions CRM** built with TypeScript end-to-end. Student PII stays encrypted server-side in PostgreSQL; the browser only receives masked values (`+91 ••••••4821`) and opaque tokens (`tok_8f2a9c`).

## What we built

- **Tri-pane admissions desk** (`/queue`, `/inbox`) — priority queue, 7-channel timeline, composer, masked inspector, softphone & 2-click disposition
- **Pipeline & scheduling** (`/pipeline`, `/calendar`) — Action Table, Kanban board, callbacks, video slots & buddy coverage
- **Analytics & compliance consoles** (`/analytics`, `/security`) — Floor Pulse, CPA funnel, append-only audit log, devices/passkeys, DPDP Rule 8(3) ledger & UEBA radar
- **Public Walk-In QR form** (`/walk-in`) — mobile-first check-in with DPDP Rule 3 notice and offline queue
- **Hardened API** — `scrypt` password + WebAuthn passkey auth, CSRF protection, IP allowlist gate, Row-Level Security (RLS), hash-chained audit trail & idempotent writes

## Hosting & infrastructure

| Layer | Platform / Tool | Role |
| :--- | :--- | :--- |
| **Frontend & Edge Proxy** | **Cloudflare Workers Static Assets** (`wrangler.jsonc`) | Serves React SPA (`frontend/dist`) and proxies `/api/*` same-origin to Render |
| **Backend API** | **Render Free Web Service** (`render.yaml`, Singapore) | Runs Fastify 5 API on Node.js 22 (`~30 s` cold start when idle) |
| **Database** | **Neon PostgreSQL 16** (`aws-ap-southeast-1`, Singapore) | Serverless Postgres with pooled `DATABASE_URL`, unpooled `DIRECT_URL`, RLS & `educrm_app` (`NOBYPASSRLS`) |
| **Local Dev DB** | **Docker Compose** (`postgres:16-alpine`) | Local Postgres on `127.0.0.1:5432` |
| **Source & CI/CD** | **GitHub** (`VINYASGM/educrm`, `feat/initial-educrm`) | Triggers auto-deploys to Cloudflare & Render |

> **Data residency note:** Singapore (`ap-southeast-1`) is used for synthetic demo data only. Move compute and database to an India region (`ap-south-1`) before storing real student PII.

## Languages & frameworks

| Area | Stack |
| :--- | :--- |
| **Languages** | TypeScript, SQL (PostgreSQL 16), HTML, CSS |
| **Frontend** (`frontend/`) | React 19, React Router 7, Vite 6, Tailwind CSS v4, Lucide React, `@simplewebauthn/browser` v14 |
| **Backend** (`backend/`) | Node.js 22+, Fastify 5, Drizzle ORM, `pg`, Zod 3, Pino 10, `@simplewebauthn/server` v14, `tsx` |
| **Security Plugins** | `@fastify/cors`, `@fastify/helmet`, `@fastify/rate-limit`, custom CSRF (`X-CSRF-Token`), AES-256-GCM + HMAC-SHA256 vault |
| **Testing & Tooling** | Vitest 3, TypeScript (`tsc --noEmit`), `drizzle-kit`, custom `ui-lint-hook` |
| **Channels** | Pluggable 7-channel adapters (currently `CHANNEL_MODE=mock` sandbox for Voice, WhatsApp, DLT SMS, Email, Chat, Video, Walk-In QR) |

## Diagrams & references

- [architecture.md](architecture.md) — Deployment & system architecture + lead lifecycle state diagram
- [uml-diagrams.md](uml-diagrams.md) — Auth & messaging sequence diagrams + core ER diagram
- [apis.md](apis.md) — Grouped API endpoint summary
- [Root README](../README.md) · [Deployment Runbook](../docs/deploy-option1.md) · [ADRs](../docs/adr/)
