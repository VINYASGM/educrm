# Technical Requirements Document (TRD)

## Project: EduCRM — Zero-Exfiltration, DPDP-Ready Omnichannel Admissions CRM

### 1. Stack & Boundary Status
- **Runtime / Framework (`ADR-0012`)**:
  - **Backend (`backend/`)**: Node.js 22+, Fastify 5, TypeScript (NodeNext, strict), Drizzle ORM, PostgreSQL 16 (Neon `ap-southeast-1` synthetic demo / Docker local), `@simplewebauthn/server` v14.2.1 + per-role `scrypt` password auth, Zod 3, Pino 10, Vitest 3 (**28/28 unit/API suites, 188/188 tests passing** excluding `db.integration.test.ts` which requires `TEST_DATABASE_URL`).
  - **Frontend (`frontend/`)**: React + TypeScript + Vite + Tailwind CSS v4 (code-split via `React.lazy` + `manualChunks`), `@simplewebauthn/browser` v14.2.0 + Email/Password login tab, `vite.config.ts` production default `VITE_API_MODE=live` (overrideable via env), Cloudflare Workers same-origin `/api/*` proxy (`frontend/worker/index.ts` → `functions/api/[[path]].ts`), Vitest (**12/12 suites, 79/79 tests passing**, `build` zero >500 kB warnings, `lint:ui` clean).
- **Gateway Integration Strategy**: Pluggable adapter interfaces for all 7 channels, defaulting to **mock/sandbox adapters** (`CHANNEL_MODE=mock`) with `ephemeralSandboxStorage` so local development and Option 1 cloud demo run at zero telecom cost.
- **Multi-Tenancy**: `tenant_id` scoping enforced across all 22 PostgreSQL tables via `FORCE ROW LEVEL SECURITY` and transaction-local `set_config('app.tenant_id', ..., true)`. Runtime `DATABASE_URL` must use a `NOBYPASSRLS` role (`educrm_app`, SQL in `docs/deploy-option1.md`).

---

### 2. Core Data Domains & Governance (India-Resident Default)
| Domain | Sensitivity | Masking / Access | Retention Floor |
| :--- | :--- | :--- | :--- |
| **Data Principal Identity & Contact Vault** | High PII (elevated `<18` / govt ID) | Encrypted at rest/transit; server-side masked for Counsellor/TL; zero bulk export | Active cycle + 1-yr Rule 8(3) quarantine |
| **Consent, Notice & Rights Ledger** | Statutory Evidence | Append-only; badges visible to Counsellor; full DPO inspection | ≥1 year post-processing |
| **Admission Opportunity & Academic Context** | Moderate Personal Data | Assigned Counsellor, pod TL, Managers; anonymized BI aggregates | Cycle + Rule 8(3) floor |
| **Omnichannel Interaction & Media Store** | High Contextual PII | Role-gated inline audio/video (no downloads); watermarked doc viewer | ≥1 year |
| **Immutable Access & View Audit Trail** | Security Telemetry | Append-only / WORM (no Admin edit/delete); DPO/Security read-only | ≥1 year in India (harmonizes CERT-In 180d) |
| **Institutional Knowledge & Attribution Master** | Operational (Non-PII) | Read-only to Counsellors; versioned Admin edits | Multi-year CPA history |

---

### 3. Performance & Latency Targets
- **Queue switch, stage/disposition click, search typing**: `<150–300 ms` perceived (optimistic UI + 10s Undo).
- **Inbound call screen-pop**: `<500 ms–1.0 s` from ring arrival.
- **WebRTC voice/video**: `<150 ms` one-way voice latency; audio-only fallback on weak broadband.
- **WhatsApp & web chat timeline render**: `<1–2 s` near-real-time async.
- **Lead capture → dedupe → allocation → auto-reply**: `<10–30 s` end-to-end.
- **Audit log capture**: Guaranteed async write, queryable within `<5–15 s`; fail-closed read guard on high-security tiers.
- **Indic STT / summary / CCPA scoring (Phase 5)**: `30–120 s` background async.

---

### 4. Security & Regulatory Controls
- **Authentication**: W3C WebAuthn passkeys (non-synced hardware-bound by default; `ALLOW_SYNCED_PASSKEYS` toggle and env-gated `PASSKEY_BOOTSTRAP_TOKEN` first-enrolment flow) + env-gated per-role `scrypt` Email & Password sign-in (`LOGIN_PASSWORD_COUNSELLOR` / `_TEAM_LEAD` / `_MANAGER` / `_DPO` with shared `LOGIN_PASSWORD` / `LOGIN_PASSWORD_HASH` fallback) + multi-IP egress verification + 4h dual-approved Emergency Failover Pass.
- **Masking**: Server-side serialization only (`+91 ••••••4821`, `r•••@gmail.com`). Opaque lead tokens for all channel invocations.
- **DPDP Lifecycle**: `Active` → `Tombstoned / Compliance-Quarantined` (hidden from counsellors, hashed into re-import suppression blocklist) → `Cryptographically Purged` on Day 366.
- **TRAI / Meta Guardrails**: Calling window enforcement (9 AM–9 PM configurable), DND/NCPR checks, `#url#`/`#cbn#` validation, GSM-7 vs. Unicode SMS part counter, 75-day template inactivity alerts, WhatsApp 24h CSW timer & dual-WABA isolation.
- **Accessibility**: IS 17802 / WCAG 2.1 Level AA floor (target WCAG 2.2 AA), keyboard operability, screen-reader support (incl. Indic scripts), reduced-motion and reduced-transparency support, plus solid-surface fallbacks when `backdrop-filter` is unsupported.
- **Liquid Glass Optical Budget**: Zero added JS animation dependencies (`0 KB`); procedural `96×96` / `96×48` Snell+Cauchy displacement textures computed once (`<3 ms`), root CSS `linear(...)` spring easing curves, GPU-composited `transform`/`opacity` only, and `contain: strict` backdrop isolation.

---

### 5. Unit-Economics Benchmarks (Pre-GST, INR)
- **Core SaaS + Security + Email + Self-Hosted Video COGS**: `₹221–₹286/seat/mo` (Lean to Peak Surge).
- **Optimized Direct Rails (Plivo WebRTC-PSTN ₹0.63/min + Meta Direct Cloud API + DLT SMS ₹0.16/SMS)**:
  - Lean (50 dials/day): `₹1,739/seat/mo` (vs `₹3,400` unoptimized)
  - Standard (80 dials/day): `₹3,063/seat/mo` (vs `₹5,882` unoptimized)
  - Peak Surge (120 dials/day): `₹4,438/seat/mo` (vs `₹8,260` unoptimized)
- **Optional Selective Indic AI (`>90s` calls, ~25%)**: `+₹219–₹525/seat/mo`.

---

### 6. Existing Workspace Tooling Substrate (`setup-antigravity`)
- **Lifecycle Hooks**: `.antigravity/hooks.json` (`branch-guard`, `shell-sandbox`, `lint-enforcer`, `knowledge-injector`, `goal-pr-creator`, `security-guard`).
- **Verification Gates**: `npm test` (99/99 passing), `npm run audit:skills` (61 skills, 0 errors, 0 warnings), `npm run graphify -- --output .antigravity/graph.json --obsidian docs/architecture`.
