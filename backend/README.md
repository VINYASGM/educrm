# EduCRM Backend

Zero-exfiltration, DPDP-ready admissions CRM API (Node.js 22+, Fastify 5, TypeScript, Drizzle ORM, PostgreSQL 16).
Synthetic demo data only until compute and storage move to an India region.

## Local setup

```powershell
cd backend
npm install
Copy-Item .env.example .env   # then replace placeholder secrets
npm run db:migrate            # applies Drizzle migrations + RLS policies
npm run db:seed               # idempotent demo seed (9 leads, 7 users)
npm run dev
```

`src/server.ts` auto-loads `backend/.env` in development and production (skipped when `NODE_ENV=test`).
Environment variables already set in the shell take precedence over `.env`. Startup fails closed with a
readable list of invalid or missing variables, and always rejects `ALLOW_DEMO_ROLE_SWITCH=true` when
`NODE_ENV=production`.

## Scripts

| Script | Purpose |
| :--- | :--- |
| `npm run dev` | Run `src/server.ts` with watch mode (`tsx watch`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run compiled server (`node dist/src/server.js`) |
| `npm test` | Vitest suite (exclude `tests/db.integration.test.ts` unless `TEST_DATABASE_URL` is set) |
| `npm run db:generate` | Generate Drizzle SQL migrations |
| `npm run db:migrate` | Apply migrations and `src/db/rls.sql` |
| `npm run db:seed` | Seed synthetic demo tenant (idempotent) |

## Endpoints

Full endpoint list: [`../tech-stack/apis.md`](../tech-stack/apis.md).

| Route | Behavior |
| :--- | :--- |
| `GET /health/live` | Always `200 { "status": "ok" }`; never touches Postgres (Render health check) |
| `GET /health/ready` | `SELECT 1` with a 2 s bound; `200 { "status": "ok" }` or `503` RFC 9457 problem |
| Any unknown route | RFC 9457 `404` (`application/problem+json`) |

All errors use RFC 9457 `application/problem+json`; server logs are Pino JSON with cookie, auth-header,
secret, and PII field redaction.

## Environment

See [`.env.example`](.env.example) for the complete annotated list.

- **Required secrets:** `DATABASE_URL`, `PII_ENCRYPTION_KEY` (32-byte base64), `BLIND_INDEX_HMAC_KEY` (≥32-byte base64), `SESSION_SECRET` (≥32 chars), `WEBHOOK_SIGNING_SECRET` (≥32 chars), `DEFAULT_TENANT_ID` (UUID).
- **Auth env vars (optional, fail-closed):** `LOGIN_PASSWORD_COUNSELLOR`, `LOGIN_PASSWORD_TEAM_LEAD`, `LOGIN_PASSWORD_MANAGER`, `LOGIN_PASSWORD_DPO` (plaintext ≥8 chars or `scrypt:` hash), shared `LOGIN_PASSWORD` / `LOGIN_PASSWORD_HASH` fallback, `PASSKEY_BOOTSTRAP_TOKEN` (≥24 chars), `ALLOW_SYNCED_PASSKEYS` (`false` default; `true` on Render demo).
- **Optional local Postgres:** `docker compose up -d` from the repository root (binds `127.0.0.1:5432`).
