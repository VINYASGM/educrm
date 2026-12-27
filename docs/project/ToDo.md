# ToDo / Roadmap: EduCRM

## Prior Phases (Workspace Tooling — `setup-antigravity`) [COMPLETED]
- [x] Phases 1–16: Lifecycle hooks (`branch-guard`, `shell-sandbox`, `lint-enforcer`, `knowledge-injector`, `goal-pr-creator`, `security-guard`), Graphify AST bridge, Obsidian ADR vault (`ADR-0001`–`0010`), 61 skills, Layer A/B skill-efficiency gates, and 99/99 tests passing.

---

## EduCRM Phase 0: Governance Docs, ADRs & Design Contract [COMPLETED]
- [x] Refresh knowledge graph (`.antigravity/graph.json`), run `audit:skills`, verify `npm test` (99/99).
- [x] Capture & approve EduCRM implementation plan (`implementation_plan.md`).
- [x] Update `PRD.md`, `TRD.md`, `Architecture.md`, `ToDo.md`, `State.md`, `context.md` with EduCRM spec.
- [x] Record `docs/adr/0011-educrm-architecture.md` and index in `docs/adr/`.
- [x] Author `DESIGN.md` (WCAG 2.2 AA / IS 17802 tokens, tri-pane layout specs, security posture badges).
- [x] Confirm open decisions (`ADR-0012`): Fastify 5 + Drizzle + Neon Postgres 16 + React 19/Vite, mock channel adapters (`CHANNEL_MODE=mock`), `tenant_id` Day-1 RLS.

## EduCRM Backend Option 1 (`backend_to_do.md`) [IN PROGRESS]
- [x] Stages 0–2: Scaffold, pure security libs, bootable Fastify server + health checks.
- [x] Stage 3 (code): Drizzle schema, RLS + anti-tamper trigger, `migrate.ts`, `idempotency.ts`, `plugins/rlsContext.ts` (TDD), `db/seed.ts` (TDD) — **113/113** unit tests pass.
- [x] Stage 3 (Neon live DB): Migrations applied, double-seed idempotency verified (zero duplicates), `audit_log` append-only trigger verified (`42501`), `/health/live` & `/health/ready` return `200`.
- [x] Stage 3 (RLS hardening): Fresh Neon `educrm-db` (`ap-southeast-1`) migrated (`0000`–`0003` + `rls.sql`), double-seeded, and hardened with `educrm_app` (`rolbypassrls = false`): foreign tenant sees `0` leads, own tenant sees `9`, `UPDATE audit_log` blocked (`42501`), pooled `DATABASE_URL` saved locally in `backend/.env`.
- [x] Stage 4 (TDD Auth, WebAuthn, CSRF, RBAC, Audit & UEBA): all routes & services complete incl. `auth/webauthn.ts` (`@simplewebauthn/server` v14.2.1 + migration `0003_lean_mockingbird.sql`) — **147/147** cumulative unit tests pass.
- [x] Stage 5 (TDD Leads, Dedupe, Allocation, Export Block & Walk-In QR): all services & routes complete — **154/154** unit tests pass.
- [x] Stage 6 (TDD 7-Channel Mocks, Messaging Guardrails & Media Proxy): all adapters, templates & messaging routes complete — **161** unit tests pass (23 files).
- [x] Stage 7 (TDD DPDP Rule 8(3), Calendar, Analytics, SSE, Catch-Up Jobs & OpenAPI 3.1): all modules complete — **167** unit tests pass (24 files).
- [x] Stage 8 (Full `app.ts` wiring + Security & Zero-PII Canary Suite): `api.integration.test.ts` & `piiLeak.test.ts` green — **177/177** tests pass (27 files).
- [x] Stage 9 (Cloudflare Pages Proxy & Live Frontend Wiring): `_redirects`, `_headers` (CSP w/ `theme-init.js` + Google Fonts), `functions/api/[[path]].ts`, `apiClient.ts` (TDD), Vite proxy, waking banner — **72/72** frontend tests (11 files), `typecheck`, `build`, `lint:ui` pass.
- [~] Stage 10 (Option 1 Cloud Deploy, Docs & Workspace Sync):
  - [x] `docs/deploy-option1.md` (incl. `NOBYPASSRLS` `educrm_app` SQL & post-deploy checklist).
  - [x] `docs/adr/0012-backend-stack-and-option1-deployment.md` added in `docs/adr/` + tracking docs synced.
  - [x] Workspace gates green (`npm test` 99/99, `npm run audit:skills` 0 errors/warnings, backend 177/177, frontend 33/33, `graphify` refreshed).
  - [x] Frontend deployed live on Cloudflare Workers Static Assets (`https://educrm.vinyas-devarmane5.workers.dev`) from standalone repo `https://github.com/VINYASGM/educrm` (`feat/initial-educrm`).
  - [x] Neon `educrm-db` ready (`0000`–`0003` applied, double-seeded, `educrm_app` `NOBYPASSRLS` verified).
  - [x] Render Blueprint deployed live (`https://educrm-api-ckca.onrender.com`): `/health/live` `200`, `/health/ready` `200`, unauth `/api/v1/leads` `401 problem+json`.
  - [x] End-to-end Worker → Render proxy verified live (`BACKEND_ORIGIN=https://educrm-api-ckca.onrender.com`; `/api/v1/leads` & `/export` → `401 problem+json` from `x-render-origin-server: Render`, `/` & `/walk-in` → `200`).
  - [x] Wired `@simplewebauthn/browser` (`^14.2.0`) into frontend (`src/services/apiClient.ts`, `src/lib/webauthn.ts`, `src/app/AppContext.tsx`, `src/features/auth/LoginPage.tsx`, `src/features/security/SecurityPage.tsx`, `tests/webauthn.test.ts` — **76/76** frontend tests across 12 files, `typecheck`, `build`, `lint:ui` pass).
  - [x] Remediated all 9 E2E test-report issues locally: `VITE_API_MODE=live` prod config, full live-mode frontend API wiring + zero-fixture hydration, env-gated first-passkey bootstrap (`PASSKEY_BOOTSTRAP_TOKEN`), reload session restore + deterministic CSRF + pre-auth CSRF exemption, prod `demo-role` block (`render.yaml` + `env.ts` + route + UI), `Idempotency-Key` consumption + `undefined` canonicalization fix, walk-in batch `payload_hash` conflict `409`, offboard self/last-manager/DPO guards, `RequireRole` route guards, and Vite code splitting (`index` `373.17 kB`). Verified: backend **184/184** (excl. `db.integration.test.ts`), frontend **79/79**, builds & `lint:ui` green.
  - [x] Added `scrypt` Email & Password login (`POST /api/v1/auth/login`, env-gated via per-role `LOGIN_PASSWORD_COUNSELLOR` / `_TEAM_LEAD` / `_MANAGER` / `_DPO` plus shared `LOGIN_PASSWORD` / `LOGIN_PASSWORD_HASH` fallback) alongside optional WebAuthn Passkeys (`LoginPage.tsx` pill toggle). Verified: backend **188/188**, frontend **79/79**.
  - [x] Added streamlined live-link-first [README.md](../../README.md) (`~30 s` cold-start callout, per-role synthetic demo credentials) and concise [`tech-stack/`](../../tech-stack/README.md) UML docs.
  - [x] Pushed auth, `render.yaml`, `README.md`, and `tech-stack/` docs to `origin/feat/initial-educrm` (`a1df673`, `8b59999`).
  - [ ] Confirm Render redeploy picked up `a1df673` with `LOGIN_PASSWORD_*` env vars, run authenticated live smoke checks across all 4 roles (incl. `/api/v1/leads/export` `403` + zero raw PII), and decide whether to keep/remove `PASSKEY_BOOTSTRAP_TOKEN`.
  - [ ] Sync `manager` display name (`Meera Deshmukh` vs `Anjali Menon`), remove unused root `@simplewebauthn/server` dep, and later upgrade `zod` v4 / `vitest` to clear `npm audit` warnings.
  - [x] Backend WebAuthn passkey enrollment & login implemented (`backend/src/modules/auth/webauthn.ts`, 4 routes, `7/7` tests).

## EduCRM Phase 1: Core Security & Containment Cluster [COMPLETED — Demo / Mock Mode]
- [x] Hardware-bound/synced WebAuthn passkey + per-role `scrypt` password login + multi-IP egress gate + 4h Emergency Failover Pass.
- [x] Shared-workstation session isolation + atomic "Offboard & Reassign" kill-switch (with self/last-manager/DPO guards).
- [x] Server-side contact masking + opaque lead tokens + "Blind Add Alternate Contact" + export/copy/print blocks.
- [x] Append-only 1-year view & action audit trail (`42501` trigger + `REVOKE`) + dynamic session watermark.
- [x] Role-based scoping (`counsellor`, `team_lead`, `manager`, `dpo`) + `RequireRole` route guards.

## EduCRM Frontend 5-Part Build Plan [COMPLETED]
- [x] Create `frontend/` directory skeleton and `frontend/README.md` folder map.
- [x] **Part 1**: Foundation, W3C DTCG tokens, branded zero-exfiltration types, mock 7-channel adapters, UI primitives & role-adaptive app shell + `⌘ K`.
- [x] **Part 2**: Tri-pane counsellor workspace (Focus Queue, Unified 7-Channel Timeline, Contextual Composer w/ WA 24h CSW & SMS GSM-7, Collapsible Inspector).
- [x] **Part 3**: Persistent floating WebRTC softphone, 2-click post-call Disposition Drawer & mobile-first Walk-In Desk QR (`/walk-in`).
- [x] **Part 4**: Dual-view Pipeline (Table default + Kanban toggle), Calendar/buddy-coverage, TL/Manager Analytics & Security/DPDP/Audit console.
- [x] **Part 5**: Polish, unit tests (`9/9`), `ui-lint-hook.js` (`0` findings), workspace gates (`99/99` tests, `0` skill audit errors), and live `/browser` QA (`1440×900`, `1280×720`, `390×844`) with all spotted bugs fixed.
- [x] **Part 6 (Liquid Glassmorphism Physics Overhaul)**: Implemented Snell/Fresnel/Cauchy optics (`liquidOptics.ts`), analytical harmonic springs (`springPhysics.ts`), shared SVG displacement caustic backdrop (`LiquidBackdrop.tsx`), pointer-specular hook (`useLiquidSurface.ts`), unified 4-tier optical CSS layer (`glass.css`), and harmonized all screens, modals, controls, and Light/Dark modes.

## EduCRM Phase 3: Lead Capture, Household Modeling & Pipeline [COMPLETED — Demo / Mock Mode]
- [x] Multi-source webhook capture, deterministic deduplication, multi-touch attribution (live telecom/ad-platform credentials pending).
- [x] Hashed suppression blocklist (blocks "zombie lead" re-imports).
- [x] Household & multi-programme deal modeling + allocation rules + SLA auto-reassignment + 48h Stuck-Lead Radar.
- [x] Education-native pipeline (Table default + Kanban toggle) + temporary leave buddy-coverage.

## EduCRM Phase 4: DPDP Compliance Ledger, Lite UEBA & Dashboards [COMPLETED — Demo / Mock Mode]
- [x] Multilingual Rule 3 notices, granular purpose consents, cross-channel opt-out sync, employee recording notice.
- [x] 3-state Rule 8(3) lifecycle (`Active → Tombstoned/Quarantined → Purged` on Day 366).
- [x] Lite UEBA view-velocity scraping alerts + 1-click session freeze.
- [x] Exception-first Team Lead & Manager dashboards (Live Floor Pulse, CPA funnels, Security Radar).

## Production Readiness (Before Real Student PII) [PENDING]
- [ ] Move PostgreSQL (Neon) and API compute (Render) from Singapore (`ap-southeast-1`) to an India region (`ap-south-1`).
- [ ] Swap `CHANNEL_MODE=mock` for live Voice, Meta WhatsApp Cloud API, TRAI DLT SMS, and Email credentials.
- [ ] Replace `OFFICE_IP_ALLOWLIST=0.0.0.0/0,::/0` with real office CIDRs and tighten demo password / synced-passkey flags.
- [ ] Rotate DB passwords and run `backend/tests/db.integration.test.ts` against a dedicated `TEST_DATABASE_URL`.

## EduCRM Phase 5: Horizon 2 / Optional Modules [FUTURE]
- [ ] Selective (`>90s`) Indic/Hinglish STT transcription, auto-notes & CCPA mis-selling phrase shield.
- [ ] Under-18 Rule 10 verifiable parental consent (DigiLocker token).
- [ ] Fact-grounded after-hours AI pre-qualification & ERP/SIS connectors.
- [ ] Live call monitoring (listen/whisper/barge) & QA scorecards.
