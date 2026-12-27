# EduCRM Option 1 Deployment Runbook (Zero-Card Demo Stack)

**Stack**:
- **Frontend**: Cloudflare Workers Static Assets (`wrangler.jsonc`, `frontend/`, build `npm run build`, output `dist/`, proxy `frontend/worker/index.ts` → `functions/api/[[path]].ts`)
- **Backend**: Render Free Web Service (`render.yaml`, Node.js 22, Fastify 5, Drizzle ORM, `region: singapore`)
- **Database**: Neon Free Tier PostgreSQL 16 (`aws-ap-southeast-1` Singapore, pooled `DATABASE_URL` + unpooled `DIRECT_URL`)

> **WARNING — Synthetic Demo Data Only**
> Neon's free tier does not offer Mumbai (`ap-south-1`). Migrate both PostgreSQL and API compute to an India region before storing any real student PII, call recordings, or production DPDP/CERT-In audit logs.

---

## 1. Provision Neon PostgreSQL 16 (`aws-ap-southeast-1`)

1. Create a Neon project in **AWS Asia Pacific (Singapore) `ap-southeast-1`** running **PostgreSQL 16**.
2. Copy both connection strings from the Neon dashboard:
   - **Unpooled** → used for `DIRECT_URL` (migrations only, `neondb_owner`).
   - **Pooled** (`-pooler` hostname) → used for `DATABASE_URL` (runtime traffic via PgBouncer transaction pooling).
3. If any DB password was ever pasted into chat, tickets, or logs, **rotate the `neondb_owner` password** in Neon → *Settings / Roles* immediately before continuing.

### 1.1 Create a `NOBYPASSRLS` Runtime Role (Required for Tenant Isolation)

Neon's default `neondb_owner` role has `rolbypassrls = true`, which bypasses Row-Level Security even with `FORCE ROW LEVEL SECURITY` enabled. Run migrations first with `neondb_owner`, then run the SQL below in the Neon SQL Editor using a freshly generated strong password (never commit the password):

```sql
-- Run as neondb_owner AFTER `npm run db:migrate`.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'educrm_app') THEN
    CREATE ROLE educrm_app LOGIN PASSWORD 'REPLACE_WITH_STRONG_RANDOM_PASSWORD' NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO educrm_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO educrm_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO educrm_app;

-- Defense-in-depth on top of the append-only trigger: revoke mutation on audit_log.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.audit_log FROM educrm_app;

-- Ensure future migrated tables grant the runtime role cleanly.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO educrm_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO educrm_app;
```

Set `DATABASE_URL` to the **pooled** URL authenticated as `educrm_app`, and keep `DIRECT_URL` set to the **unpooled** `neondb_owner` URL strictly for `npm run db:migrate` / `npm run db:seed`.

### 1.2 Apply Migrations, Seed & Verify RLS

Run locally from `backend/` (replace placeholders via your shell env, never commit `.env`):

```powershell
cd backend
npm run db:migrate
npm run db:seed
npm run db:seed   # Verify idempotency (must not duplicate rows)
```

Verify RLS isolation as `educrm_app` inside a transaction:

```sql
BEGIN;
SELECT set_config('app.tenant_id', '99999999-9999-4999-8999-999999999999', true);
SELECT count(*) FROM public.leads;  -- Expected: 0
ROLLBACK;
```

Verify append-only audit protection (must fail with SQLSTATE `42501`):

```sql
UPDATE public.audit_log SET summary = 'tamper-test';
DELETE FROM public.audit_log;
```

---

## 2. Generate Cryptographic Keys

Generate fresh keys locally and store them only in Render Environment Variables:

```powershell
node -e "console.log('PII_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('base64'))"
node -e "console.log('BLIND_INDEX_HMAC_KEY=' + require('crypto').randomBytes(32).toString('base64'))"
node -e "console.log('SESSION_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('WEBHOOK_SIGNING_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
```

---

## 3. Deploy Render Free Web Service (`render.yaml`)

1. Push to `feat/initial-educrm` (or merge via PR to `master`).
2. In Render → **New → Blueprint**, point to this repository. Render reads [`render.yaml`](../render.yaml):
   - Service: `educrm-api` (`runtime: node`, `region: singapore`, `plan: free`)
   - Root dir: `backend`
   - Build: `npm ci --include=dev && npm run build`
   - Start: `npm start`
   - Health check: `/health/live` (returns instant `200` without waking Neon)
3. Populate the `sync: false` secrets in Render:
   | Env Var | Value |
   | :--- | :--- |
   | `DATABASE_URL` | Neon **pooled** URI using `educrm_app` (`NOBYPASSRLS`) |
   | `DIRECT_URL` | Neon **unpooled** URI using `neondb_owner` (or omit at runtime) |
   | `PII_ENCRYPTION_KEY` | 32-byte base64 AES-256-GCM key |
   | `BLIND_INDEX_HMAC_KEY` | ≥32-byte base64 HMAC-SHA256 key |
   | `SESSION_SECRET` | ≥32 random chars |
   | `WEBHOOK_SIGNING_SECRET` | ≥32 random chars |
   | `DEFAULT_TENANT_ID` | `00000000-0000-4000-8000-000000000001` (matches seed) |
   | `LOGIN_PASSWORD_COUNSELLOR` / `_TEAM_LEAD` / `_MANAGER` / `_DPO` | Optional per-role password (≥8 chars) or `scrypt:` hash |
   | `LOGIN_PASSWORD` / `LOGIN_PASSWORD_HASH` | Optional shared fallback password or `scrypt:` hash |
   | `PASSKEY_BOOTSTRAP_TOKEN` | Optional ≥24-char token for first-passkey bootstrap |
   | `ALLOW_SYNCED_PASSKEYS` | `true` in `render.yaml` demo (set `false` for hardware-only) |
   | `OFFICE_IP_ALLOWLIST` | `0.0.0.0/0,::/0` in demo (replace with office CIDRs in prod) |
   | `CORS_ORIGIN` | `https://educrm.vinyas-devarmane5.workers.dev` (or your origin) |
   | `WEBAUTHN_RP_ID` | `educrm.vinyas-devarmane5.workers.dev` |
   | `WEBAUTHN_ORIGIN` | `https://educrm.vinyas-devarmane5.workers.dev` |
4. Note the deployed origin: `https://educrm-api-ckca.onrender.com` (or your assigned `*.onrender.com` URL).
5. Probe health:
   - `GET https://<service>.onrender.com/health/live` → `200 {"status":"ok"}`
   - `GET https://<service>.onrender.com/health/ready` → `200 {"status":"ok"}`

> **Render Free-Tier Cold Starts & Jobs**
> Render spins down idle free web services (`~30 s` typical wake-up, frontend tolerates up to `75 s` with a waking banner in `apiClient.ts`). After wake-up, a `manager` or `dpo` can trigger idempotent catch-up sweeps via `POST /api/v1/admin/jobs/run`.

---

## 4. Deploy Cloudflare Workers Static Assets (`wrangler.jsonc`)

1. Connect the GitHub repository (`feat/initial-educrm`) in **Cloudflare Dashboard → Workers & Pages** (uses [`wrangler.jsonc`](../wrangler.jsonc)).
2. Configure build settings:
   - **Build command**: `cd frontend && npm ci && npm run build` (`vite.config.ts` defaults production builds to `VITE_API_MODE=live`)
   - **Assets directory**: `./frontend/dist` (`not_found_handling: "single-page-application"`)
   - **Worker entrypoint**: `./frontend/worker/index.ts` (`run_worker_first: ["/api/*"]`)
   - **Var**: `BACKEND_ORIGIN` set in `wrangler.jsonc` (`https://educrm-api-ckca.onrender.com`, no trailing slash)
3. Verify included files are deployed:
   - `frontend/public/_redirects` (`/*  /index.html  200`) — prevents 404 on SPA reloads such as `/walk-in` and `/security?tab=audit`.
   - `frontend/public/_headers` — CSP, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, immutable `/assets/*`.
   - `frontend/functions/api/[[path]].ts` — same-origin proxy preserving cookies and streaming SSE (`/api/v1/stream`) unbuffered.

---

## 5. Production Readiness Checklist & Post-Deploy Verification

- [ ] `https://educrm.vinyas-devarmane5.workers.dev/walk-in` and `/security?tab=audit` reload with HTTP `200` (no 404).
- [ ] `GET /api/v1/leads` without cookie returns RFC 9457 `401`.
- [ ] Authenticated cookie carries `HttpOnly; SameSite=Strict; Secure`.
- [ ] `GET /api/v1/leads/export` returns `403` and appends `EXPORT_DENIED` in `audit_log`.
- [ ] DevTools Network / SSE payloads contain zero raw student phones, emails, or govt IDs.
- [ ] `ALLOW_DEMO_ROLE_SWITCH=false` and `DEMO_MODE=false` are set before any non-demo use (backend fails closed on boot if `NODE_ENV=production && DEMO_MODE=false && ALLOW_DEMO_ROLE_SWITCH=true`).
- [ ] `neondb_owner` password rotated and runtime `DATABASE_URL` uses `educrm_app` (`NOBYPASSRLS`).

## 6. Known Deferred Items (Before Pilot / Production)

- **Root `package.json` cleanup**: `@simplewebauthn/server` is also listed in workspace root `package.json`; it is already declared in `backend/package.json` (used by Render `rootDir: backend`) and can be removed from root.
- **Manager display name sync**: `Meera Deshmukh` in `frontend/src/app/AppContext.tsx` vs `Anjali Menon` in `backend/src/db/seed.ts` (both emails map to `usr_manager`).
- **Dependency audit**: Planned upgrade of `zod` v4 and `vitest` to clear `npm audit` warnings.
- **India data residency**: Move Neon + API compute to Mumbai (`ap-south-1` / equivalent India region) prior to onboarding real student PII.
