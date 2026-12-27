# Architecture & State Diagrams

## 1. Deployment & System Architecture

```mermaid
flowchart LR
    User["Browser / Mobile User"] --> CF["Cloudflare Workers Static Assets"]
    CF -->|"SPA (React 19)"| User
    CF -->|"/api/* proxy (same-origin)"| Render["Render Free Web Service (Fastify 5)"]
    Render --> Gate["Auth + CSRF + IP Gate"]
    Gate --> Core["Domain Modules & PII Masker"]
    Core --> Neon["Neon PostgreSQL 16 (RLS + Vault)"]
    Core --> Audit["Append-Only audit_log"]
    Core --> Adapters["7-Channel Adapters (Mock Mode)"]
    GH["GitHub (feat/initial-educrm)"] -.->|"Auto-deploy"| CF
    GH -.->|"Auto-deploy"| Render
```

### How a request flows

1. The browser loads static assets from **Cloudflare Workers Static Assets** (`wrangler.jsonc`).
2. API calls go to `/api/*` on the same origin; the Worker (`frontend/worker/index.ts`) forwards them with cookies and SSE streams to **Render** (`BACKEND_ORIGIN`).
3. **Render** validates session cookies, CSRF token, IP allowlist, and role before entering a PostgreSQL transaction scoped to `app.tenant_id`.
4. **Neon PostgreSQL 16** enforces Row-Level Security (`educrm_app`, `NOBYPASSRLS`), keeps raw PII encrypted in `pii_vault`, and blocks `UPDATE`/`DELETE` on `audit_log`.

## 2. Lead Pipeline & DPDP Lifecycle

```mermaid
stateDiagram-v2
    [*] --> New
    New --> Contacted
    Contacted --> CounsellingDone
    CounsellingDone --> Shortlisted
    Shortlisted --> ApplicationStarted
    ApplicationStarted --> DocsVerified
    DocsVerified --> FeeApplied
    FeeApplied --> Enrolled
    Contacted --> Lost
    Lost --> Quarantined: DPDP Rule 8(3) opt-out / erasure
    Quarantined --> Purged: Day 366 purge job
    Enrolled --> [*]
    Purged --> [*]
```
