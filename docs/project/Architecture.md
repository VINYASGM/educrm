# Architecture Document: EduCRM & Workspace Guardrails

## 1. EduCRM Target Architecture (Direction A — Zero-Exfiltration Fortress CRM)

EduCRM separates **untrusted browser endpoints** from **raw student PII and direct telecom rails** using a strict server-side containment boundary:

```mermaid
flowchart TD
    subgraph Client ["Verified Office Browser (4-8 GB RAM Friendly)"]
        UI["Tri-Pane Workspace<br/>(Focus Queue · Timeline · Context Rail)"]
        Softphone["Floating WebRTC Softphone<br/>+ 2-Click Disposition"]
        WM["Dynamic Session Watermark<br/>+ Sandboxed Doc Viewer"]
    end

    subgraph Gate ["Zero-Trust Access Gate"]
        WebAuthn["Hardware-Bound Passkey<br/>(W3C WebAuthn)"]
        IPGate["Multi-IP Allowlist<br/>+ 4h Emergency Failover Pass"]
        RBAC["Role & Tenant Scoping<br/>(Counsellor / TL / Mgr / DPO)"]
    end

    subgraph Core ["EduCRM Server Core (India-Resident)"]
        Masker["Server-Side PII Masker<br/>& Opaque Lead Token Resolver"]
        Audit["Append-Only 1-Year Audit Log<br/>+ Lite UEBA Velocity Detector"]
        DPDP["DPDP Consent Ledger &<br/>3-State Rule 8(3) Quarantine"]
        LeadEngine["Lead Capture · Dedupe ·<br/>Hashed Suppression · Allocation"]
    end

    subgraph Channels ["Pluggable 7-Channel Gateway Adapters"]
        Voice["WebRTC-to-PSTN Voice"]
        WA["Meta WhatsApp Cloud API<br/>(24h CSW + Burst Coalescer)"]
        SMS["TRAI DLT SMS<br/>(GSM-7/Unicode + Fallback)"]
        Email["Transactional/1:1 Email"]
        Chat["Web Chat & Browser Video"]
        QR["Walk-In Desk QR"]
    end

    UI --> WebAuthn
    UI --> IPGate
    WebAuthn --> RBAC
    IPGate --> RBAC
    RBAC --> Masker
    Masker --> Audit
    Masker --> LeadEngine
    Masker --> DPDP
    Masker --> Channels
```

---

## 2. Core Interdependency Clusters
1. **Containment-Usability Cluster**: Server-side masking + export block **must** ship alongside 100% in-app channel execution + in-app manager drill-down dashboards.
2. **Office-Lock Resilience Cluster**: Device + IP gate **must** ship alongside dual-ISP failover / 4h Emergency Pass + shared-workstation session isolation + atomic offboarding kill-switch.
3. **WhatsApp Continuity Cluster**: Cloud API **must** ship alongside 24h CSW timer + 1-click template recovery + reply coalescer + DLT SMS fallback.
4. **DPDP Lifecycle Cluster**: Erasure/withdrawal **must** ship alongside Rule 8(3) 1-year quarantine vault + hashed re-import suppression blocklist.

---

## 3. Frontend Optical Rendering & Physics Layer (`frontend/src/`)
- **Pure Physics Libraries** (`0 KB` added deps): `src/lib/liquidOptics.ts` (Snell refraction, Schlick Fresnel, BK7 Cauchy dispersion, superellipse meniscus SDF displacement field) and `src/lib/springPhysics.ts` (exact damped harmonic oscillator, CSS `linear(...)` timing synthesis, incompressible press scale).
- **Shared Stage & Filter Bank**: `src/components/ui/LiquidBackdrop.tsx` mounts once inside `AppProvider` (and `AppErrorBoundary`), rendering the fixed Lissajous caustic light field and procedural SVG `<feDisplacementMap>` chromatic lens filters with progressive `@supports` enhancement and solid fallbacks.
- **Interactive Specular Layer**: `src/hooks/useLiquidSurface.ts` + `src/styles/glass.css` drive 4-tier optical thickness (`.glass-recessed`, `.glass-pane`/`.glass-card`, `.glass-lens`/`.glass-lens-refract`, `.glass-inverse`/`.glass-note`) uniformly across every route in Light and Dark themes.

## 4. Workspace Governance Substrate (`setup-antigravity`)
The repository continues to enforce automated hooks (`.antigravity/hooks.json`), AST topology (`.antigravity/graph.json`), Obsidian ADRs (`docs/adr/ADR-0001`–`0012`), and 61 Antigravity-native skills validated by `npm run audit:skills` and `npm test`.

## 5. Option 1 Backend & Edge Proxy Topology (`ADR-0012`)
- **Edge / Frontend**: Cloudflare Workers Static Assets (`frontend/dist`, built with `vite.config.ts` production default `VITE_API_MODE=live`, route-level `React.lazy` + `manualChunks`) serves static assets with SPA fallback and CSP headers, while `frontend/worker/index.ts` delegates `/api/*`, cookies, and SSE streams unbuffered to `BACKEND_ORIGIN` via `functions/api/[[path]].ts`. Route guards (`RequireAuth` + `RequireRole`) enforce role scoping on `/analytics` and `/security`.
- **API Core (`backend/`)**: Fastify 5 (`src/app.ts`) mounts security headers, RFC 9457 error handler, `rlsContextPlugin` (with `withIdempotentTx` consuming `Idempotency-Key`), `authContextPlugin`, `csrfPlugin` (exempting pre-auth password login, WebAuthn login/bootstrap, and public walk-in POSTs), health probes (`/health/live`, `/health/ready`), and all domain modules (`auth` incl. env-gated per-role `scrypt` password login, `PASSKEY_BOOTSTRAP_TOKEN` first-passkey bootstrap, `ALLOW_SYNCED_PASSKEYS` toggle, hardened prod `demo-role` block, and safe offboarding guards; `audit`, `leads`, `walkin` w/ `payload_hash` conflict detection, `templates`, `messaging`, `dpdp`, `calendar`, `analytics`, `stream`, `jobs`).
- **Persistence**: Neon PostgreSQL 16 (`ap-southeast-1` synthetic demo only) with 22 RLS-protected tables, anti-tamper `audit_log` triggers (`42501`), and `educrm_app` (`NOBYPASSRLS`) runtime role documented in [deploy-option1.md](../deploy-option1.md).
- **UML & Stack Summary**: Concise deployment, sequence, state, ER, and API overview in [tech-stack/](../../tech-stack/README.md).
