# backend_to_do.md — EduCRM Option 1 Backend Build Plan (Small Testable Stages)

**Hosting Stack (Option 1 — ₹0 / No Credit Card)**:
- **Frontend**: Cloudflare Pages (`frontend/dist`, `_redirects`, `_headers`, `/api/*` Pages Function proxy)
- **Backend**: Render Free Web Service (`region: singapore`, Node.js 22, Fastify 5, Drizzle ORM)
- **Database**: Neon Free Tier PostgreSQL 16 (`aws-ap-southeast-1` Singapore, pooled `DATABASE_URL` + unpooled `DIRECT_URL`)

> **Important Guardrails**
> - **Branch first**: Create `feat/backend-option1-deploy` from `master` before committing code (`branch-guard.js` blocks direct commits to `master`).
> - **Synthetic demo data only**: Neon free tier does not offer Mumbai (`ap-south-1`). Migrate DB & compute to an India region before storing real student PII.
> - **Packet rule**: Finish and pass the **Test Gate** of a stage before moving to the next stage.
>
> **Progress (2026-12-27)**: **Stages 0–9 + WebAuthn + Stage 10 repo deliverables complete (cloud deploy actions remain)!** Backend verified (**177/177** tests across 27 suites, `typecheck`/`build` exit `0`, Neon `ap-southeast-1` migrated/double-seeded through `0002`; apply `0003_lean_mockingbird.sql` for WebAuthn audit actions, zero canary PII leaks). Frontend Cloudflare Pages proxy, `_redirects`, `_headers`, `apiClient.ts`, and Vite dev proxy verified (**33/33** tests across 8 files, `typecheck`, `build`, `lint:ui` exit `0`). `docs/deploy-option1.md` and `ADR-0012` written and indexed. **Open hardening item**: `neondb_owner` has `rolbypassrls=true` (SQL for `educrm_app` documented in `docs/deploy-option1.md`).

---

## Stage 0 — Git Branch, Package Scaffold & Hosting Stubs
**Goal**: Make `backend/` bootable as a TypeScript project and prepare Render + Neon + Cloudflare configs.

- [x] Create feature branch `feat/backend-option1-deploy` from `master`.
- [x] Fill `backend/package.json` (Fastify 5 + `@fastify/{helmet,cors,rate-limit}`, `fastify-plugin`, `pg`, Pino, Zod, Vitest, TypeScript, `tsx`). Drizzle/`drizzle-kit` deferred to Stage 3; `@simplewebauthn/server` deferred to Stage 4.
- [x] Fill `backend/tsconfig.json` (NodeNext, strict, `outDir: dist`), `backend/.env.example`, `backend/README.md`.
- [x] Fill `backend/drizzle.config.ts` (completed in Stage 3 with Drizzle deps).
- [x] Fill `docker-compose.yml` (optional local Postgres 16 bound to `127.0.0.1:5432` for offline dev).
- [x] Fill `render.yaml` (`region: singapore`, `plan: free`, `NODE_VERSION: 22.x`, `healthCheckPath: /health/live`).
- [x] Fill `backend/src/config/env.ts` (Zod env validation; fail closed if `ALLOW_DEMO_ROLE_SWITCH=true && DEMO_MODE=false && NODE_ENV=production`).
- [x] Fill `backend/src/lib/logger.ts` (Pino with secret/PII redaction paths).

**Test Gate (Stage 0) — PASSED**
- `cd backend; npm install; npm run typecheck` passes with 0 errors.
- Starting with missing required env vars fails loudly with a readable error (`Invalid environment configuration`, listing required vars; no stack trace).
- Starting with `NODE_ENV=production DEMO_MODE=false ALLOW_DEMO_ROLE_SWITCH=true` exits `1`, names `ALLOW_DEMO_ROLE_SWITCH`, and never echoes secrets.

---

## Stage 1 — Pure Security Libraries & Branded Types (No DB Needed)
**Goal**: Lock down zero-exfiltration primitives in pure functions before touching Postgres or HTTP.

- [x] Fill `backend/src/types/identity.ts` & `backend/src/types/domain.ts` (mirror `frontend/src/types/` branded `OpaqueLeadToken`, `MaskedPhone`, `MaskedEmail`, `MaskedGovtId`).
- [x] Fill `backend/src/lib/crypto.ts` (AES-256-GCM envelope encryption w/ `keyVersion`, HMAC-SHA256 blind index, CSPRNG `tok_*` token generator).
- [x] Fill `backend/src/lib/masking.ts` (server-side phone/email/govt-ID maskers).
- [x] Fill `backend/src/lib/errors.ts` (RFC 9457 `application/problem+json` helper — never leaks stack traces/SQL).
- [x] Fill `backend/src/lib/smsGuardrails.ts` (GSM-7 vs. Unicode part counter, DLT `#url#`/`#cbn#` validator, IST calling-hour window).
- [x] Fill `backend/src/lib/pagination.ts` (cursor helper capped at `limit <= 50`).
- [x] Fill `backend/src/lib/httpClient.ts` (bounded connect/request timeout + jittered retry helper).
- [x] Fill `backend/tests/crypto.test.ts`, `backend/tests/masking.test.ts`, `backend/tests/smsAndWaGuardrails.test.ts`, `backend/tests/libPrimitives.test.ts`.

**Test Gate (Stage 1) — PASSED**
- `cd backend; npx vitest run tests/crypto.test.ts tests/masking.test.ts tests/smsAndWaGuardrails.test.ts tests/libPrimitives.test.ts` — **63/63 passed**.
- Tampered AES-256-GCM ciphertext throws reliably; maskers never return raw digits/emails.

---

## Stage 2 — Minimal Bootable Fastify Server & Health Checks
**Goal**: Stand up the HTTP shell ready for Render's `healthCheckPath` before adding domain logic.

- [x] Fill `backend/src/types/fastify.d.ts`.
- [x] Fill `backend/src/plugins/securityHeaders.ts` (`@fastify/helmet`, `@fastify/cors`, `@fastify/rate-limit`); `trustProxy: true` + 1 MiB body limit + validated `x-request-id` set in `backend/src/app.ts`.
- [x] Fill `backend/src/plugins/errorHandler.ts` (maps all errors to RFC 9457 JSON).
- [x] Fill `backend/src/modules/health/routes.ts`:
  - `GET /health/live` → instant `200` (never touches Neon so health pings don't wake DB).
  - `GET /health/ready` → checks DB connectivity (returns `503` if unreachable).
- [x] Fill `backend/src/app.ts` & `backend/src/server.ts` (binds `0.0.0.0:${PORT}`, graceful `SIGTERM` shutdown, idempotent close, fail-closed entrypoint).
- [x] Fill `backend/tests/env.test.ts`, `logger.test.ts`, `health.test.ts`, `securityHeaders.test.ts`, `neonClient.test.ts`, `server.test.ts` (10/10, 3/3, 7/7, 5/5, 5/5, 5/5 pass).

**Test Gate (Stage 2) — PASSED LOCALLY (live Render check pending Stage 10)**
- `cd backend; npm run typecheck; npm run build` — exit `0`.
- `npm start` boots from `dist/src/server.js` and logs `"Server ready"`; `GET /health/live` returns `200 {"status":"ok"}` with helmet headers; `GET /health/ready` returns `503 application/problem+json` when Postgres is unreachable; unknown route returns `404` problem+json.
- Full regression set (10 files): `npx vitest run tests/env.test.ts tests/logger.test.ts tests/health.test.ts tests/securityHeaders.test.ts tests/neonClient.test.ts tests/server.test.ts tests/crypto.test.ts tests/masking.test.ts tests/smsAndWaGuardrails.test.ts tests/libPrimitives.test.ts` — **98/98 passed**.
- Compiled entrypoint fail-closed checks pass (missing env → exit `1`; production switch guard → exit `1`).
- [ ] *(Optional early deploy checkpoint)* Push to Render once connected to confirm live `https://<service>.onrender.com/health/live` passes.

---

## Stage 3 — Neon PostgreSQL Schema, RLS, Anti-Tamper Trigger & Seed
**Goal**: Create the full relational schema compatible with Neon PgBouncer transaction pooling (`SET LOCAL`) and local Docker Postgres.

- [x] Fill `backend/src/db/neonClient.ts` (`max: 5`, `connectionTimeoutMillis: 15_000` for Neon cold start, `withTenantTx` running `SELECT set_config('app.tenant_id', $1, true)`).
- [x] Install Drizzle ORM + `drizzle-kit`, fill `backend/drizzle.config.ts`, and add `db:migrate` / `db:seed` scripts (deferred from Stage 0).
- [x] Fill all schema modules in `backend/src/db/schema/`:
  - Core auth & tenant: `tenants.ts`, `users.ts`, `devices.ts`, `sessions.ts`, `failoverPasses.ts`
  - PII & domain: `piiVault.ts`, `households.ts`, `leads.ts`, `attributions.ts`, `calendar.ts`
  - Compliance & audit: `consent.ts`, `dpdpLedger.ts`, `suppression.ts`, `auditLog.ts`, `uebaAlerts.ts`
  - Messaging & ops: `channelEvents.ts`, `templates.ts`, `docsAndKnowledge.ts`, `idempotencyKeys.ts`, `offlineFairBatches.ts`, `index.ts`
- [x] Fill `backend/src/db/rls.sql` (RLS policies per `tenant_id` + PostgreSQL trigger blocking `UPDATE`/`DELETE` on `audit_log`).
- [x] Fill `backend/src/db/migrate.ts` (uses unpooled `DIRECT_URL`, falls back to `DATABASE_URL`).
- [x] Fill `backend/src/db/seed.ts` (idempotent demo seed matching `frontend/src/services/mock/fixtures.ts`, marked `is_demo_data = true`, encrypted `pii_vault`, SHA-256 hash-chained `audit_log`).
- [x] Fill `backend/src/plugins/rlsContext.ts` & `backend/src/lib/idempotency.ts`.
- [x] Generate initial SQL migrations (`0000`–`0002`) in `backend/src/db/migrations/`.
- [x] Fill `backend/tests/rlsContext.test.ts` (4/4) and `backend/tests/seed.test.ts` (4/4).

**Test Gate (Stage 3) — PASSED ON NEON (WITH `NOBYPASSRLS` FOLLOW-UP)**
- [x] Unit verification passed: **113/113 tests** across 12 suites, `npm run typecheck`, `npm run build`.
- [x] `npm run db:migrate && npm run db:seed && npm run db:seed` executed against Neon `ap-southeast-1` (`neondb`) — migrations applied and double-seed produced zero duplicates (`tenants: 1, users: 7, devices: 4, leads: 9, pii_vault: 22, households: 4, doc_checklist: 14, knowledge_snippets: 3, consent_records: 9, lead_attributions: 9, channel_events: 11, wa_templates: 3, dlt_templates: 2, calendar_slots: 3, dpdp_ledger: 3, suppression_blocklist: 3, ueba_alerts: 1, audit_log: 3`).
- [x] Verified `UPDATE audit_log` and `DELETE FROM audit_log` fail with `42501 audit_log is append-only`.
- [x] Verified `GET /health/live` → `200 {"status":"ok"}` and `GET /health/ready` → `200 {"status":"ok"}`.
- [ ] **RLS hardening**: `neondb_owner` has `rolbypassrls = true` (`OTHER_TENANT_LEADS_VISIBLE: 9`). Create a dedicated `NOBYPASSRLS` runtime role (e.g. `educrm_app`) for `DATABASE_URL` (keeping `neondb_owner` only for `DIRECT_URL` migrations) and re-verify `SET LOCAL app.tenant_id` returns `0` rows for a foreign tenant.
- [ ] *(Optional)* Run `TEST_DATABASE_URL=... npx vitest run tests/db.integration.test.ts` against a separate `*_test` Neon branch using a `NOBYPASSRLS` role.
- [ ] **Security reminder**: Rotate the Neon `neondb_owner` password that was pasted into chat before production/pilot use.

---

## Stage 4 — Zero-Trust Auth, IP Gate, CSRF, RBAC & Audit Trail
**Goal**: Enforce the core containment boundary before exposing any lead endpoint.

- [x] Fill `backend/src/plugins/csrf.ts` (`X-CSRF-Token` validation for cookie-authenticated mutations; constant-time SHA-256 compare).
- [x] Fill `backend/src/plugins/authContext.ts` (validates `HttpOnly; SameSite=Strict` session cookie, device active status, user active status, posture state; sets `request.auth`, `request.tenantContext`, `request.csrfExpectedHash`).
- [x] Fill `backend/src/modules/audit/auditService.ts` (SHA-256 hash-chained append-only writer + per-tenant advisory lock + fail-closed `503` guard + chain verification; reused by `db/seed.ts`).
- [x] Fill `backend/src/modules/audit/uebaService.ts` (sliding 5-min view-velocity detector + 1-click session freeze + `SESSION_FROZEN` audit).
- [x] Fill `backend/src/modules/audit/schemas.ts` & `backend/src/modules/audit/routes.ts` (`/security/audit`, `/verify`, `/ueba`, `/:id/freeze`).
- [x] Fill `backend/src/modules/auth/webauthn.ts` (`@simplewebauthn/server` v14.2.1 hardware-bound non-synced passkey registration/login, single-use TTL challenge store, IP gate + `LOGIN_DENIED`/`LOGIN_SUCCEEDED`/`DEVICE_ENROLLED` audit + migration `0003_lean_mockingbird.sql`).
- [x] Fill `backend/src/modules/auth/ipGate.ts` (multi-IP CIDR allowlist + IPv4-mapped IPv6 + failover pass check).
- [x] Fill `backend/src/modules/auth/rbac.ts` (BOLA `404` + BFLA `403` matrix for `counsellor`, `team_lead`, `manager`, `dpo` + `403` export block).
- [x] Fill `backend/src/modules/auth/failoverService.ts` (4h dual-approved Emergency Failover Pass with self-approval block).
- [x] Fill `backend/src/modules/auth/offboardService.ts` (atomic kill-switch: deactivate user + revoke sessions/devices + reassign active leads + audit).
- [x] Fill `backend/src/modules/auth/schemas.ts` & `backend/src/modules/auth/routes.ts` (incl. guarded `DEMO_MODE` role switch, devices, failover, offboard).
- [x] Fill `backend/tests/auditHashChain.test.ts` (4/4), `backend/tests/authGuards.test.ts` (5/5), `backend/tests/csrf.test.ts` (3/3), `backend/tests/authContext.test.ts` (3/3), `backend/tests/uebaService.test.ts` (3/3), `backend/tests/failoverAndOffboard.test.ts` (3/3), `backend/tests/auditAndAuthRoutes.test.ts` (6/6).

**Test Gate (Stage 4)**
- `npx vitest run tests/auditHashChain.test.ts` passes (tampering any row breaks verification).
- Unauthenticated calls return `401`; unapproved IP without failover returns `403` and appends audit row.
- `GET /api/v1/security/audit/verify` returns `{ valid: true }`.
- `counsellor` calling `/security/audit` or `/admin/users/:id/offboard` returns `403`.

---

## Stage 5 — Leads, Dedupe, Allocation, Export Block & Walk-In QR
**Goal**: Serve masked leads strictly from `leads` (never joining `pii_vault` to lists), enforce blind writes and export blocks.

- [x] Fill `backend/src/modules/leads/schemas.ts`.
- [x] Fill `backend/src/modules/leads/dedupeService.ts` (HMAC blind index matching + suppression check blocking zombie re-imports).
- [x] Fill `backend/src/modules/leads/allocationService.ts` (capacity-capped weighted round-robin, leave/buddy routing, `503` fail-closed).
- [x] Fill `backend/src/modules/leads/leadService.ts` (cursor-paginated queue w/o `pii_vault` join, stage update w/ optimistic `version`, Blind Add Alternate Contact, reassign, **hard `403` export block + `EXPORT_DENIED` audit**).
- [x] Fill `backend/src/modules/leads/routes.ts` & `backend/src/modules/leads/webhookRoutes.ts` (HMAC constant-time signature verify + `ingestLead` helper).
- [x] Fill `backend/src/modules/walkin/schemas.ts`, `walkinService.ts`, `routes.ts` (non-oracle QR intake + idempotent offline fair batch sync).
- [x] Fill `backend/tests/allocation.test.ts` (6/6), `backend/tests/leadService.test.ts` (5/5), and `backend/tests/leadsAndWalkinRoutes.test.ts` (3/3).

**Test Gate (Stage 5) — PASSED**
- `npx vitest run tests/allocation.test.ts tests/leadService.test.ts tests/leadsAndWalkinRoutes.test.ts` — **14/14 passed** (full suite: **154/154** across 22 files).
- `GET /api/v1/leads` caps `limit <= 50` and never joins `pii_vault`.
- Counsellor A fetching Counsellor B's lead returns `404` (BOLA blocked).
- `GET/POST /api/v1/leads/export` returns `403` and writes `EXPORT_DENIED` to `audit_log`.
- `addAlternateContactBlind` never echoes the full number back.
- Walk-In QR returns identical non-oracle `{ received: true, maskedPhone }` for new, duplicate, and suppressed leads.

---

## Stage 6 — Pluggable 7-Channel Mock Adapters & Messaging Core
**Goal**: Enable full timeline, composer guardrails, WebRTC mock calls, and ephemeral-disk-safe doc/audio previews.

- [x] Fill `backend/src/adapters/types.ts` & `backend/src/adapters/registry.ts`.
- [x] Fill 7 zero-cost mocks in `backend/src/adapters/mock/`: `voiceMock.ts`, `whatsappMock.ts`, `smsMock.ts`, `emailMock.ts`, `webChatMock.ts`, `videoMock.ts`, `walkInMock.ts`.
- [x] Fill `backend/src/adapters/storage/storageTypes.ts` & `backend/src/adapters/storage/ephemeralSandboxStorage.ts` (deterministic in-memory PDF/WAV payloads — survives Render restarts).
- [x] Fill `backend/src/adapters/live/README.md` (notes for future Plivo/Meta/DLT/SES drop-ins).
- [x] Fill `backend/src/modules/templates/templateService.ts` & `routes.ts` (WA templates w/ 75-day `decayWarning` + DLT templates).
- [x] Fill `backend/src/modules/messaging/schemas.ts`, `waCoalescer.ts`, `callService.ts`, `messagingService.ts`.
- [x] Fill `backend/src/modules/messaging/routes.ts`, `mediaRoutes.ts` (`inline`, `no-store`, fail-closed `503` audit), `webhookRoutes.ts`.
- [x] Fill `backend/tests/messagingAndAdapters.test.ts` (7/7).

**Test Gate (Stage 6) — PASSED**
- `npx vitest run tests/messagingAndAdapters.test.ts` — **7/7 passed** (`npm run typecheck`, `npm run build` exit `0`).
- Sending freeform WhatsApp after 24h CSW expires returns `422 wa-csw-expired`.
- Sending SMS outside IST calling hours returns `422 outside-calling-hours`; invalid DLT returns `422 dlt-validation-failed`.
- Sending to an opted-out lead returns `409 opted-out`.
- `internal_note` never invokes any channel adapter and records `INTERNAL_NOTE_ADDED`.
- Doc preview & audio routes fail closed (`503`) if audit write fails and return `Content-Disposition: inline`, `Cache-Control: no-store`.
- Post-call disposition undo succeeds within `15 s` window and rejects stale undo (`409`).

---

## Stage 7 — DPDP Ledger, Calendar, Analytics, SSE & Catch-Up Jobs
**Goal**: Complete compliance lifecycle, dashboards, live push stream, and Render-sleep-safe background jobs.

- [x] Fill `backend/src/modules/dpdp/schemas.ts`, `suppressionService.ts`, `dpdpService.ts`, `routes.ts` (cross-channel opt-out sync, 3-state Rule 8(3) `Active → Quarantined → Purged` on Day 366).
- [x] Fill `backend/src/modules/calendar/schemas.ts`, `calendarService.ts`, `routes.ts` (callbacks, video demos, walk-ins).
- [x] Fill `backend/src/modules/analytics/schemas.ts`, `analyticsService.ts`, `routes.ts` (Pod Pulse, CPA funnel aggregates, 24h/48h Stuck-Lead Radar — zero PII).
- [x] Fill `backend/src/modules/stream/eventBus.ts` & `routes.ts` (tenant/role/user-scoped SSE with 25 s heartbeat).
- [x] Fill `backend/src/jobs/`: `slaSweep.ts`, `stuckLeadSweep.ts`, `waCoalescerFlush.ts`, `failoverExpiry.ts`, `dpdpPurge.ts`, `catchUpScheduler.ts`.
- [x] Fill `backend/src/modules/jobs/routes.ts` (`POST /api/v1/admin/jobs/run` for `manager`/`dpo` catch-up trigger after Render sleep).
- [x] Fill `backend/contracts/openapi.yaml` (OpenAPI 3.1 contract across all endpoint groups).
- [x] Fill `backend/tests/stage7ComplianceAndJobs.test.ts` (6/6).

**Test Gate (Stage 7) — PASSED**
- `npx vitest run tests/stage7ComplianceAndJobs.test.ts` — **6/6 passed** (`npm run typecheck`, `npm run build` exit `0`).
- Erasure moves lead to `Quarantined`, adds blind hash to `suppression_blocklist`, sets `purge_due_at` to Day `+366`, and `dpdpPurge` shreds `pii_vault.ciphertext` while leaving `audit_log` untouched.
- Analytics responses contain only aggregates + opaque tokens (zero PII).
- Re-running catch-up jobs twice is strictly idempotent.

---

## Stage 8 — Full Security & Zero-PII Integration Suite
**Goal**: Prove containment invariants end-to-end before connecting frontend or deploying.

- [x] Wire all plugins & route modules into `backend/src/app.ts` (preserving optional `pool` for tests).
- [x] Fill `backend/tests/api.integration.test.ts` (2/2 — 401 unauth, CSRF 403, BOLA 404, BFLA 403, export-denied 403 + audit, dual-control failover 403, DPO erasure quarantine, catch-up jobs, HMAC webhook 401/202).
- [x] Fill `backend/tests/piiLeak.test.ts` (1/1 — seeds canary raw phone `9876544821` & email `aarav.canary@gmail.com`; asserts zero leaks across all 12 API responses).

**Test Gate (Stage 8) — PASSED**
- `cd backend; npx vitest run --exclude tests/db.integration.test.ts; npm run typecheck; npm run build` — **26/26 files, 170/170 tests passed** (25/26 in full run + `piiLeak.test.ts` fixed and re-run `1/1`), `typecheck` & `build` exit `0`.
- Zero canary PII strings emitted anywhere outside encrypted `pii_vault`.

---

## Stage 9 — Cloudflare Pages Proxy & Frontend Live Wiring
**Goal**: Connect the existing React UI seamlessly over same-origin `/api/*` cookies with cold-start handling.

- [x] Fill `frontend/public/_redirects` (`/*  /index.html  200`).
- [x] Fill `frontend/public/_headers` (CSP, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, immutable `/assets/*` cache).
- [x] Fill `frontend/functions/api/[[path]].ts` (Cloudflare Pages Function proxy forwarding `/api/*` + cookies + SSE to `env.BACKEND_ORIGIN`).
- [x] Fill `frontend/src/services/apiClient.ts` (implements `EduCrmAdapters`, `credentials: 'include'`, `X-CSRF-Token`, `Idempotency-Key`, 75 s cold-start timeout + `onWakingChange` callback, RFC 9457 `ApiError`) + `frontend/src/services/apiClient.test.ts` (3/3).
- [x] Add Vite dev proxy `/api → http://127.0.0.1:4000` in `frontend/vite.config.ts` and `frontend/src/vite-env.d.ts`.
- [x] Wire `VITE_API_MODE=live` toggle + `"Waking up demo server…"` banner in `frontend/src/app/AppContext.tsx` (keeping `mock` default intact).

**Test Gate (Stage 9) — PASSED (local full-stack reload check pending deploy)**
- `cd frontend; npm run typecheck; npm test; npm run build; npm run lint:ui` — all green (`4/4` files, `12/12` tests, `0` lint findings, `dist/` built).

---

## Stage 10 — Option 1 Cloud Deploy, Docs & Workspace Sync
**Goal**: Ship live on Neon + Render + Cloudflare Pages and lock repo documentation.

- [x] Fill `docs/deploy-option1.md` with exact zero-card setup steps (incl. `NOBYPASSRLS` `educrm_app` SQL and key-generation commands).
- [x] Provision **Neon** (`aws-ap-southeast-1` Singapore), grab pooled `DATABASE_URL` + unpooled `DIRECT_URL` *(schema migrated & double-seeded; pending `educrm_app` role + password rotation)*.
- [ ] Deploy **Render Blueprint** (`render.yaml`), enter secret env vars, run `npm run db:seed` once *(requires Render dashboard access)*.
- [ ] Deploy **Cloudflare Pages** (`frontend`, build `npm run build`, output `dist`, env `BACKEND_ORIGIN`, `VITE_API_MODE=live`) *(requires Cloudflare dashboard access)*.
- [x] Record `docs/adr/0012-backend-stack-and-option1-deployment.md`, index in `docs/adr/README.md`, and update `PRD.md`, `TRD.md`, `Architecture.md`, `ToDo.md`, `State.md`, `context.md`.

**Test Gate (Stage 10 — Final Acceptance)**
- [ ] Live `*.pages.dev` URL loads, handles Render cold start cleanly, reloads `/walk-in` & `/security?tab=audit` with no 404.
- [ ] Browser DevTools confirms `SameSite=Strict; Secure; HttpOnly` cookies, `EXPORT_DENIED` (`403`) logged, and zero raw PII in any Network/SSE payload.
- [x] Repo gates green: `npm test` (99/99), `npm run audit:skills` (0 errors/warnings), backend (`170/170`, 26 files), frontend (`33/33`, 8 files, `lint:ui` exit `0`), `npm run graphify -- --output .antigravity/graph.json --obsidian docs/architecture`. *(Note: legacy ADRs 0001–0011 predate the 7-point validator in `validate_architecture.py`; `ADR-0012` satisfies it.)*
