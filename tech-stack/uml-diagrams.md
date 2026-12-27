# UML Diagrams

## 1. Login & Session Sequence (Password or Passkey)

```mermaid
sequenceDiagram
    participant U as User Browser
    participant CF as Cloudflare Worker
    participant API as Render Fastify API
    participant DB as Neon PostgreSQL

    U->>CF: POST /api/v1/auth/login (email, password)
    CF->>API: Forward request
    API->>DB: SELECT active user by code
    DB-->>API: user (role, workstation)
    API->>API: Verify scrypt password hash & IP allowlist
    API->>DB: INSERT session + LOGIN_SUCCEEDED audit_log
    API-->>CF: 200 OK + HttpOnly Cookie + csrfToken
    CF-->>U: Signed in (redirect to /queue)
```

> Optional WebAuthn passkeys follow the same session creation pattern via `/api/v1/auth/webauthn/{login,bootstrap}/{options,verify}`.

## 2. Masked Lead Read & Outbound Message Sequence

```mermaid
sequenceDiagram
    participant U as Counsellor UI
    participant API as Fastify API
    participant DB as Neon Postgres (RLS)
    participant CH as Channel Adapter (Mock)

    U->>API: GET /api/v1/leads/tok_8f2a9c
    API->>DB: SET LOCAL app.tenant_id and SELECT lead
    DB-->>API: Masked phone/email + consent state
    API->>DB: INSERT LEAD_VIEWED audit_log
    API-->>U: Masked lead JSON (zero raw PII)

    U->>API: POST /api/v1/leads/tok_8f2a9c/messages (+ X-CSRF-Token)
    API->>API: Check DPDP consent & WA 24h window / TRAI hours
    API->>CH: Send via adapter (Voice/WA/SMS/Email/Chat)
    API->>DB: INSERT channel_events + audit_log
    API-->>U: 201 Created (event + SSE broadcast)
```

## 3. Core Database ER Diagram (Simplified)

EduCRM has **22 tables** in PostgreSQL 16 (all tenant-scoped with RLS). Key entities:

```mermaid
erDiagram
    TENANTS ||--o{ USERS : "has"
    TENANTS ||--o{ LEADS : "owns"
    USERS ||--o{ DEVICES : "enrols"
    USERS ||--o{ SESSIONS : "starts"
    USERS ||--o{ LEADS : "assigned to"
    LEADS ||--o{ PII_VAULT : "encrypted PII"
    LEADS ||--o{ CONSENT_RECORDS : "DPDP flags"
    LEADS ||--o{ CHANNEL_EVENTS : "timeline"
    LEADS ||--o{ HOUSEHOLDS : "links"
    TENANTS ||--o{ AUDIT_LOG : "append-only"

    TENANTS {
        uuid id PK
        text name
        text region
    }
    LEADS {
        uuid id PK
        uuid tenant_id FK
        text token
        text stage
        text masked_phone
        text masked_email
    }
    PII_VAULT {
        uuid id PK
        uuid lead_id FK
        text kind
        text ciphertext
        text blind_hash
    }
    AUDIT_LOG {
        uuid id PK
        int seq
        text action
        text prev_hash
        text entry_hash
    }
```

Other supporting tables: `doc_checklist`, `knowledge_snippets`, `lead_attributions`, `wa_templates`, `dlt_templates`, `calendar_slots`, `dpdp_ledger`, `suppression_blocklist`, `ueba_alerts`, `failover_passes`, `idempotency_keys`, and `offline_fair_batches`.
