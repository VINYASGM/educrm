# ADR-0012: Backend Runtime Stack & Option 1 Zero-Cost Deployment Topology

Status: Accepted
- **Date**: 2026-12-27
- **Reversibility**: Type 2 (Two-Way Door — portable Postgres + adapter interfaces allow moving compute/DB to India region or swapping channel providers)
- **Authors**: Workspace Architect
- **Tags**: #architecture #backend #deployment #security #educrm

## Context & Problem Statement
Following [[0011-educrm-architecture|ADR-0011]], EduCRM needed a concrete backend runtime, ORM, database pooling strategy, and zero-cost hosting topology to validate the Zero-Exfiltration Fortress CRM end-to-end with synthetic demo data before committing to paid India-resident cloud infrastructure or live telecom credentials.

## Decision Drivers
- **Zero-cost validation**: ₹0 / no-credit-card hosting for demo and integration QA.
- **Strict TypeScript & schema safety**: Share branded zero-exfiltration types (`OpaqueLeadToken`, `MaskedPhone`, `MaskedEmail`, `MaskedGovtId`) between frontend and backend with runtime Zod validation and RFC 9457 error envelopes.
- **Serverless PostgreSQL pooling compatibility**: Support PgBouncer transaction pooling (`SET LOCAL` via `set_config(..., true)`) and cold-start timeouts.
- **Same-origin cookie security**: Avoid cross-site cookie weakening while keeping `HttpOnly; SameSite=Strict; Secure` session cookies and unbuffered SSE streaming.
- **Clean upgrade path to India residency**: Keep adapters, storage, and Postgres portable to `ap-south-1` / India-hosted infrastructure for production pilots.

## Considered Options
1. **Option 1 — Fastify 5 + Drizzle ORM + Neon PostgreSQL 16 (Singapore) + Render Free + Cloudflare Pages Proxy**: Minimal cold-start overhead, explicit SQL control for RLS/triggers, same-origin `/api/*` Pages Function proxy, zero-card free tier.
2. **Next.js Full-Stack Monolith**: Couples frontend optical workspace and backend containment boundary inside one runtime; weakens clean API boundary and increases build/bundle complexity.
3. **Paid India-Region Managed Stack (ECS/RDS Mumbai + Live Plivo/Meta)**: Premature fixed cost during synthetic demo validation.

## Why Alternatives Were Rejected
- **Next.js Full-Stack Monolith**: Rejected because keeping the untrusted React UI strictly separated from the containment API server simplifies CSP, cookie scoping, and independent security auditing.
- **Paid India-Region Managed Stack**: Rejected for the demo phase because recurring cloud + telecom spend is unnecessary before validating containment flows on synthetic data.

## Decision Outcome
Chosen Option: **Option 1 — Fastify 5 + Drizzle ORM + Neon PostgreSQL 16 + Render Free + Cloudflare Pages Function Proxy**.

- **API Runtime**: Node.js 22+, Fastify 5, `@simplewebauthn/server` v14.2.1, Zod, Pino (with PII/secret redaction), Vitest (`27` suites, `177` unit/integration tests passing).
- **Database & Isolation**: Drizzle ORM + raw SQL `rls.sql` applying `FORCE ROW LEVEL SECURITY` on all 22 tables (`app.tenant_id` set transaction-locally via `withTenantTx`) plus PostgreSQL triggers blocking `UPDATE`/`DELETE`/`TRUNCATE` on `audit_log` (`SQLSTATE 42501`). Runtime traffic MUST use a dedicated `NOBYPASSRLS` role (`educrm_app`), reserving `neondb_owner` solely for `DIRECT_URL` migrations.
- **Same-Origin Edge Proxy**: `frontend/functions/api/[[path]].ts` forwards `/api/*`, cookies, and SSE streams unbuffered to `BACKEND_ORIGIN` so `SameSite=Strict` cookies work identically in production and local Vite dev proxy.
- **Ephemeral-Safe Mock Layer**: 7 pluggable mock channel adapters (`voice`, `whatsapp`, `sms`, `email`, `webChat`, `video`, `walkIn`) and deterministic in-memory `ephemeralSandboxStorage` survive Render container restarts.
- **Sleep-Safe Background Jobs**: Idempotent catch-up sweeps (`slaSweep`, `stuckLeadSweep`, `waCoalescerFlush`, `failoverExpiry`, `dpdpPurge`) exposed via `manager`/`dpo`-gated `POST /api/v1/admin/jobs/run` rather than assuming an always-on cron daemon.
- **Health Isolation**: `GET /health/live` never touches PostgreSQL so Render probes do not wake Neon; `GET /health/ready` runs `SELECT 1` with a `2 s` timeout.

### Positive Consequences
- Enforces full containment invariants (server-side masking, CSRF, BOLA `404`, BFLA `403`, hard `EXPORT_DENIED`, SHA-256 hash-chained audit trail, zero canary PII leaks) on ₹0 infrastructure.
- Keeps frontend standalone (`VITE_API_MODE=mock` default) while supporting `VITE_API_MODE=live` with `75 s` cold-start handling.
- Clean separation allows lifting backend + PostgreSQL to an India region (`ap-south-1`) and swapping `CHANNEL_MODE=live` adapters without changing API contracts (`backend/contracts/openapi.yaml`).

### Negative Consequences / Tradeoffs
- Neon free tier runs in `ap-southeast-1` (Singapore), not India — **synthetic demo data only** until migrated.
- Render Free services sleep after inactivity, introducing cold-start latency and requiring manual/triggered catch-up sweeps.
- Hardware-bound WebAuthn passkey registration & authentication (`backend/src/modules/auth/webauthn.ts` using `@simplewebauthn/server` v14.2.1) rejects synced/backed-up credentials and enforces `OFFICE_IP_ALLOWLIST` + failover gates on login.
- Remaining operational items: applying migration `0003_lean_mockingbird.sql` to Neon, `educrm_app` (`NOBYPASSRLS`) role creation, and optional frontend WebAuthn browser wiring (`@simplewebauthn/browser`).

## Failure Modes & Risks
- **RLS Bypass via Owner Role**: Connecting runtime traffic as `neondb_owner` (`rolbypassrls = true`) silently disables tenant isolation. Mitigated by requiring the `NOBYPASSRLS` `educrm_app` role for `DATABASE_URL` in `docs/deploy-option1.md`.
- **Render Cold-Start Latency & Missed Timers**: Free-tier sleep pauses background intervals. Mitigated by `75 s` frontend timeout + waking banner and idempotent `POST /api/v1/admin/jobs/run` catch-up sweeps.
- **Accidental Real PII on Singapore Free Tier**: Storing real student data outside India violates residency assumptions. Mitigated by synthetic-only banner, warnings in `docs/deploy-option1.md`, and mandatory India-region migration gate.

## Validation
- Automated verification: `cd backend; npm run typecheck; npm run build; npx vitest run --exclude tests/db.integration.test.ts` (**27/27 suites, 177/177 tests**, zero canary PII leaks).
- Frontend proxy & client verification: `cd frontend; npm run typecheck; npm test; npm run build; npm run lint:ui` (**8/8 suites, 33/33 tests**).
- Post-deploy manual checks tracked in `docs/deploy-option1.md` (health probes, `HttpOnly; SameSite=Strict; Secure` cookie check, `EXPORT_DENIED` `403`, and `educrm_app` RLS query returning `0` rows for a foreign tenant).

## Invariants & Compliance Rules
- Production deployments with `NODE_ENV=production` and `DEMO_MODE=false` MUST fail closed on startup if `ALLOW_DEMO_ROLE_SWITCH=true`.
- Runtime `DATABASE_URL` MUST connect as a `NOBYPASSRLS` PostgreSQL role with `UPDATE`/`DELETE`/`TRUNCATE` revoked on `public.audit_log`.
- Real student PII MUST NOT be loaded into Option 1 Singapore infrastructure; India-region migration is a hard gate before any pilot or production tenant.
- All new endpoints and DTOs MUST remain documented in `backend/contracts/openapi.yaml` and covered by the canary zero-PII leak suite (`backend/tests/piiLeak.test.ts`).
