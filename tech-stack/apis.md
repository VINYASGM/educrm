# API Summary

All errors follow **RFC 9457** (`application/problem+json`). Protected routes require an `HttpOnly; SameSite=Strict` session cookie; mutations require `X-CSRF-Token` and support `Idempotency-Key` where needed.

| Group | Endpoints | Notes |
| :--- | :--- | :--- |
| **Health** | `GET /health/live`, `GET /health/ready` | Liveness (no DB) & Postgres readiness check |
| **Auth** | `POST /api/v1/auth/login`, `GET /api/v1/auth/session`, `POST /api/v1/auth/logout`, `POST /api/v1/auth/webauthn/{register,login,bootstrap}/{options,verify}`, `POST /api/v1/auth/demo-role` | Per-role `scrypt` passwords or WebAuthn passkeys; `demo-role` blocked in prod |
| **Security & Devices** | `GET /api/v1/security/devices`, `POST /api/v1/security/failover/{request,:id/approve,:id/end}`, `POST /api/v1/admin/users/:id/offboard` | Manager / DPO access |
| **Leads** | `GET /api/v1/leads`, `GET /api/v1/leads/:token`, `PATCH /api/v1/leads/:token/stage`, `POST /api/v1/leads/:token/alternate-contacts`, `POST /api/v1/leads/:token/reassign`, `GET /api/v1/leads/:token/events`, `GET/POST /api/v1/leads/export` | Returns masked PII only; `/export` blocked (`403`) & audited |
| **Messaging & Voice** | `POST /api/v1/leads/:token/messages`, `POST /api/v1/leads/:token/calls/{start,end}`, `POST/DELETE /api/v1/leads/:token/dispositions`, `GET /api/v1/leads/:token/docs/:docId/preview`, `GET /api/v1/leads/:token/events/:eventId/audio`, `GET /api/v1/templates/{whatsapp,dlt}` | Uses mock 7-channel adapters when `CHANNEL_MODE=mock` |
| **Walk-In & Webhooks** | `POST /api/v1/walk-in`, `POST /api/v1/walk-in/batch`, `POST /api/v1/webhooks/leads/:source`, `POST /api/v1/webhooks/channels/:provider` | Walk-in is public; webhooks require HMAC secret |
| **DPDP, Audit & UEBA** | `POST /api/v1/leads/:token/consent/opt-out`, `GET /api/v1/security/dpdp`, `POST /api/v1/security/dpdp/requests/:token/erasure`, `GET /api/v1/security/audit`, `GET /api/v1/security/audit/verify`, `GET /api/v1/security/ueba`, `POST /api/v1/security/ueba/:id/freeze` | Hash-chain verification & velocity freeze |
| **Analytics, Calendar & Stream** | `GET /api/v1/analytics/{pulse,cpa,stuck}`, `GET/POST /api/v1/calendar`, `GET /api/v1/stream`, `POST /api/v1/admin/jobs/run` | Real-time updates via SSE (`/api/v1/stream`) |
