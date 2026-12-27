# ADR-0011: EduCRM Baseline Architecture & Zero-Exfiltration Containment Strategy

- **Status**: Accepted (runtime stack selection deferred to Phase 1 kickoff)
- **Date**: 2026-12-26
- **Authors**: Workspace Architect
- **Tags**: #architecture #security #educrm #dpdp #containment

## Context & Problem Statement
EduCRM targets Indian higher-education admissions floors facing acute insider lead theft, 5-tab tool sprawl, post-October 2026 Meta WhatsApp pricing inflation, and India's 13 May 2027 DPDP Act enforcement cliff. The system must enforce zero-exfiltration containment without breaking high-velocity counsellor workflows (80–100 dials/day on 4–8 GB RAM office hardware).

## Decision Drivers
- Prevent raw student PII from entering browser payloads or personal devices.
- Harmonize DPDP Act 2023 / Rules 2025 (Sec 12(3) erasure vs. Rule 8(3) 1-year retention) and CERT-In 180-day India log residency.
- Keep software + native security COGS lean (`₹221–₹286/seat/mo` baseline) with zero-markup pass-through telecom adapters.
- Avoid premature lock-in to live telecom providers or heavy enterprise VDI/MDM stacks.

## Considered Options
1. **Direction A — Zero-Exfiltration Fortress CRM** (Category 1: WebAuthn non-synced passkeys + multi-IP egress + server-side masking + visible watermark + append-only 1-year audit log).
2. **Direction B — Gateway Overlay** (omits native capture/pipeline; high ERP debt).
3. **Direction C — AI-Native Low-Headcount Engine** (high per-minute voice cost & parental trust risk).
4. **Direction D — Two-Sided Student Passport Network** (blocked on registered DPDP Consent Managers).

## Decision Outcome
Chosen Option: **Direction A — Zero-Exfiltration Fortress CRM** with:
- **Category 1 Containment Baseline** (`~₹35/seat/mo` infra overhead, zero heavy desktop agent, dual-ISP failover via 4h Emergency Pass).
- **Pluggable 7-Channel Gateway Adapters** (mock/sandbox adapters first for Phase 2 dev/QA; live Plivo/Meta Cloud API/DLT/SES later).
- **3-State DPDP Rule 8(3) Lifecycle**: `Active` → `Tombstoned / Compliance-Quarantined` (hashed into re-import suppression blocklist) → `Cryptographically Purged` on Day 366.
- **`tenant_id` Row-Level Isolation** designed into all core data domains from Day 1.
- **India-Only Default Residency** for all PII, recordings, and audit logs.

### Positive Consequences
- Directly closes personal-phone shadow IT and bulk export poaching vectors.
- Keeps local development zero-cost via mock channel adapters.
- Preserves clean upgrade paths for Horizon 2 (selective Indic AI, DigiLocker Rule 10, managed-browser hybrid tier).

### Negative Consequences / Tradeoffs
- Cannot physically stop smartphone photography of monitors (mitigated via server-side masking + dynamic watermarking + Lite UEBA velocity alerts).
- Strict office-only access requires smooth dual-ISP failover and rapid shift handover UX.

## Invariants & Compliance Rules
- Raw student contact identifiers (phones, emails, govt IDs) MUST NEVER be serialized to Counsellor or Team Lead browser responses.
- Every profile view, timeline open, audio play, doc preview, search query, and denied access event MUST write to an append-only audit log with ≥1-year retention.
- Erasure requests MUST NOT hard-delete Rule 8(3) compliance logs or omit hashed suppression entries.
- External runtime framework/ORM choice MUST be confirmed with the user before installing dependencies in Phase 1.
