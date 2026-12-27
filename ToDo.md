# ToDo / Roadmap: EduCRM

## Prior Phases (Workspace Tooling — `setup-antigravity`) [COMPLETED]
- [x] Phases 1–16: Lifecycle hooks (`branch-guard`, `shell-sandbox`, `lint-enforcer`, `knowledge-injector`, `goal-pr-creator`, `security-guard`), Graphify AST bridge, Obsidian ADR vault (`ADR-0001`–`0010`), 61 skills, Layer A/B skill-efficiency gates, and 99/99 tests passing.

---

## EduCRM Phase 0: Governance Docs, ADRs & Design Contract [IN PROGRESS]
- [x] Refresh knowledge graph (`.antigravity/graph.json`), run `audit:skills`, verify `npm test` (99/99).
- [x] Capture & approve EduCRM implementation plan (`implementation_plan.md`).
- [x] Update `PRD.md`, `TRD.md`, `Architecture.md`, `ToDo.md`, `State.md`, `context.md` with EduCRM spec.
- [x] Record `docs/adr/ADR-0011-educrm-architecture.md` and index in `docs/adr/README.md`.
- [x] Author `DESIGN.md` (WCAG 2.2 AA / IS 17802 tokens, tri-pane layout specs, security posture badges).
- [ ] Confirm open decisions with user: runtime stack, mock vs. live channel providers, `tenant_id` scope.

## EduCRM Backend Option 1 (`backend_to_do.md`) [IN PROGRESS]
- [x] Stages 0–2: Scaffold, pure security libs, bootable Fastify server + health checks.
- [x] Stage 3 (code): Drizzle schema, RLS + anti-tamper trigger, `migrate.ts`, `idempotency.ts`, `plugins/rlsContext.ts` (TDD), `db/seed.ts` (TDD) — **113/113** unit tests pass.
- [x] Stage 3 (Neon live DB): Migrations applied, double-seed idempotency verified (zero duplicates), `audit_log` append-only trigger verified (`42501`), `/health/live` & `/health/ready` return `200`.
- [ ] Stage 3 (RLS hardening): Create a `NOBYPASSRLS` runtime role for `DATABASE_URL` (`neondb_owner` bypasses RLS) and rotate the chat-shared DB password.
- [x] Stage 4 (TDD Auth, WebAuthn, CSRF, RBAC, Audit & UEBA): all routes & services complete incl. `auth/webauthn.ts` (`@simplewebauthn/server` v14.2.1 + migration `0003_lean_mockingbird.sql`) — **147/147** cumulative unit tests pass.
- [x] Stage 5 (TDD Leads, Dedupe, Allocation, Export Block & Walk-In QR): all services & routes complete — **154/154** unit tests pass.
- [x] Stage 6 (TDD 7-Channel Mocks, Messaging Guardrails & Media Proxy): all adapters, templates & messaging routes complete — **161** unit tests pass (23 files).
- [x] Stage 7 (TDD DPDP Rule 8(3), Calendar, Analytics, SSE, Catch-Up Jobs & OpenAPI 3.1): all modules complete — **167** unit tests pass (24 files).
- [x] Stage 8 (Full `app.ts` wiring + Security & Zero-PII Canary Suite): `api.integration.test.ts` & `piiLeak.test.ts` green — **177/177** tests pass (27 files).
- [x] Stage 9 (Cloudflare Pages Proxy & Live Frontend Wiring): `_redirects`, `_headers` (CSP w/ `theme-init.js` + Google Fonts), `functions/api/[[path]].ts`, `apiClient.ts` (TDD), Vite proxy, waking banner — **72/72** frontend tests (11 files), `typecheck`, `build`, `lint:ui` pass.
- [~] Stage 10 (Option 1 Cloud Deploy, Docs & Workspace Sync):
  - [x] `docs/deploy-option1.md` (incl. `NOBYPASSRLS` `educrm_app` SQL & post-deploy checklist).
  - [x] `docs/adr/0012-backend-stack-and-option1-deployment.md` indexed in `docs/adr/README.md` + tracking docs synced.
  - [x] Workspace gates green (`npm test` 99/99, `npm run audit:skills` 0 errors/warnings, backend 177/177, frontend 33/33, `graphify` refreshed).
  - [ ] Manual cloud steps: apply migration `0003_lean_mockingbird.sql` + `educrm_app` role + password rotation in Neon, Render Blueprint deploy (`render.yaml`), Cloudflare Pages deploy.
  - [x] Backend WebAuthn passkey enrollment & login implemented (`backend/src/modules/auth/webauthn.ts`, 4 routes, `7/7` tests). Optional follow-up: wire `@simplewebauthn/browser` in `frontend/`.

## EduCRM Phase 1: Core Security & Containment Cluster [PENDING]
- [ ] Hardware-bound WebAuthn passkey + multi-IP egress gate + 4h Emergency Failover Pass.
- [ ] Shared-workstation session isolation + atomic "Offboard & Reassign" kill-switch.
- [ ] Server-side contact masking + opaque lead tokens + "Blind Add Alternate Contact" + export/copy/print blocks.
- [ ] Append-only 1-year view & action audit trail + dynamic session watermark.
- [ ] Role-based scoping (Counsellor, Team Lead, Manager/Admin, DPO).

## EduCRM Frontend 5-Part Build Plan [COMPLETED]
- [x] Create `frontend/` directory skeleton and `frontend/README.md` folder map.
- [x] **Part 1**: Foundation, W3C DTCG tokens, branded zero-exfiltration types, mock 7-channel adapters, UI primitives & role-adaptive app shell + `⌘ K`.
- [x] **Part 2**: Tri-pane counsellor workspace (Focus Queue, Unified 7-Channel Timeline, Contextual Composer w/ WA 24h CSW & SMS GSM-7, Collapsible Inspector).
- [x] **Part 3**: Persistent floating WebRTC softphone, 2-click post-call Disposition Drawer & mobile-first Walk-In Desk QR (`/walk-in`).
- [x] **Part 4**: Dual-view Pipeline (Table default + Kanban toggle), Calendar/buddy-coverage, TL/Manager Analytics & Security/DPDP/Audit console.
- [x] **Part 5**: Polish, unit tests (`9/9`), `ui-lint-hook.js` (`0` findings), workspace gates (`99/99` tests, `0` skill audit errors), and live `/browser` QA (`1440×900`, `1280×720`, `390×844`) with all spotted bugs fixed.
- [x] **Part 6 (Liquid Glassmorphism Physics Overhaul)**: Implemented Snell/Fresnel/Cauchy optics (`liquidOptics.ts`), analytical harmonic springs (`springPhysics.ts`), shared SVG displacement caustic backdrop (`LiquidBackdrop.tsx`), pointer-specular hook (`useLiquidSurface.ts`), unified 4-tier optical CSS layer (`glass.css`), and harmonized all screens, modals, controls, and Light/Dark modes.

## EduCRM Phase 3: Lead Capture, Household Modeling & Pipeline [PENDING]
- [ ] Multi-source webhook capture, deterministic deduplication, multi-touch attribution.
- [ ] Hashed suppression blocklist (blocks "zombie lead" re-imports).
- [ ] Household & multi-programme deal modeling + allocation rules + SLA auto-reassignment + 48h Stuck-Lead Radar.
- [ ] Education-native pipeline (Table default + Kanban toggle) + temporary leave buddy-coverage.

## EduCRM Phase 4: DPDP Compliance Ledger, Lite UEBA & Dashboards [PENDING]
- [ ] Multilingual Rule 3 notices, granular purpose consents, cross-channel opt-out sync, employee recording notice.
- [ ] 3-state Rule 8(3) lifecycle (`Active → Tombstoned/Quarantined → Purged` on Day 366).
- [ ] Lite UEBA view-velocity scraping alerts + 1-click session freeze.
- [ ] Exception-first Team Lead & Manager dashboards (Live Floor Pulse, CPA funnels, Security Radar).

## EduCRM Phase 5: Horizon 2 / Optional Modules [FUTURE]
- [ ] Selective (`>90s`) Indic/Hinglish STT transcription, auto-notes & CCPA mis-selling phrase shield.
- [ ] Under-18 Rule 10 verifiable parental consent (DigiLocker token).
- [ ] Fact-grounded after-hours AI pre-qualification & ERP/SIS connectors.
- [ ] Live call monitoring (listen/whisper/barge) & QA scorecards.
