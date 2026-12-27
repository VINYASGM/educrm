# Product Requirements Document (PRD)

## Project: EduCRM — Zero-Exfiltration, DPDP-Ready Omnichannel Admissions CRM

### 1. Strategic Wedge & Vision
EduCRM targets Indian higher education, online-degree agencies, EdTech inside-sales floors, study-abroad consultancies, and regional coaching centres with **Direction A: Zero-Exfiltration Fortress CRM**, anchored on three mutually reinforcing pillars:
1. **Containment Without Friction** — raw student PII stays strictly server-side; counsellors authenticate rapidly on registered office devices within verified office networks, view masked identifiers (`+91 ••••••4821`), and execute every channel action in one click while every view and action writes to an immutable 1-year audit trail.
2. **One Unified 7-Channel Gateway & Household Timeline** — merges Voice (WebRTC-to-PSTN), Official WhatsApp Cloud API, DLT SMS, Email, Web Chat, Browser Video, and QR Walk-Ins into one chronological student/household context governed natively by Indian DPDP, TRAI, Meta, and CCPA rules.
3. **Pass-Through Unit-Economics Transparency** — separates lean software licensing from zero-markup direct telecom/Meta connectivity, paired with UX-embedded cost controls (WebRTC masked voice, WhatsApp reply coalescing, selective `>90s` Indic AI).

---

### 2. Core Personas
- **Riya Sharma — Admissions Counsellor**: Primary daily user; 80–100 calls/day + ~40 WhatsApp threads; needs fast single-pane workflow, zero personal-phone shadow IT, and 2-click dispositions.
- **Vikram Nair — Team Lead / Floor Supervisor**: Manages 12 counsellors; needs live SLA pulse, stuck-lead radar, listen/whisper/barge QA, and leave buddy-coverage.
- **Meera Deshmukh — Head of Admissions / Ops Manager**: Owns seat-fill targets and ad spend; needs source-to-enrolment CPA dashboards, poaching prevention, and DPDP/TRAI readiness.
- **Arjun Verma — IT / Security Admin & DPO**: Manages device/IP enrollment, ISP failover, DSR rights requests (90-day statutory SLA), and 6h CERT-In / 72h DPB breach packs.
- **Aarav / Rajesh / Ananya — Prospective Students & Parents (Data Principals)**: Require transparent fees, verified UGC-DEB/NAAC legitimacy, zero spam resale, and instant cross-channel opt-out.

---

### 3. Mandatory (Must-Have) Requirements
1. **Office-Network & Registered-Device Access Gate**: Dual verification requiring approved office network egress (multi-IP allowlist / router tunnel) AND cryptographically enrolled office device (non-synced hardware-bound WebAuthn passkey). Includes 4-hour dual-approved Emergency Failover Pass and shared-workstation session isolation. *(Option 1 demo also supports env-gated per-role `scrypt` Email & Password sign-in alongside optional/synced passkeys.)*
2. **Server-Enforced Contact Masking & Tokenized Actions**: Phones, alternate numbers, emails, and govt IDs (Aadhaar/PAN/APAAR) masked server-side prior to browser delivery. Actions execute via opaque lead tokens; includes "Blind Add Alternate Contact" and last-4 verification hints.
3. **Bulk Export, Print & Copy-Exfiltration Block**: Zero CSV/Excel export for counsellors/TLs; pagination/query caps; disabled bulk copy/print on PII tables; role-gated, dual-approved, watermarked exports for Admins/DPOs only.
4. **Immutable View-Level & Action Audit Log (1-Year Floor)**: Append-only, tamper-evident log capturing every view, timeline open, audio play, doc preview, search, edit, stage transition, login, and denied access for ≥1 year (India-resident).
5. **Unified 7-Channel Gateway & Single Student Timeline**: Inbound/outbound Voice, WhatsApp Cloud API, DLT SMS, Email, Web Chat, Browser Video, and Walk-In QR unified into one chronological timeline.
6. **Multi-Source Lead Capture & Deduplication Engine**: Automated capture from websites, Meta/Google Lead Ads, aggregators (Shiksha, Collegedunia, CollegeDekho), missed calls, inbound WA, web chat, and walk-in QR—with deterministic deduplication and hashed suppression blocklist.
7. **Deterministic Lead Allocation & SLA Rebalancing**: Rules by programme, language, campus/state, source, shift/leave roster, capacity-capped weighted round-robin, and SLA auto-reassignment.
8. **Counselling Pipeline & Next-Action Enforcement**: Education-native stages (`New → Contacted → Counselling Done → Shortlisted/Demo → Application Started → Docs Verified → Fee/Portal Applied → Enrolled / Lost-Reason`) with mandatory ≤2-click disposition and next follow-up date.
9. **Role-Based Views & Least-Privilege Scoping**: Counsellor (assigned leads only), Team Lead (pod leads, SLA, QA), Manager/Admin (org ROI, security/audit console, device registry).
10. **Foundational DPDP Notice, Consent & Erasure Ledger**: Versioned multilingual Rule 3 notices, granular purpose consents (Enquiry / Promo / Recording), under-18 minor flag, 1-click cross-channel opt-out sync, and 3-state Rule 8(3) lifecycle (`Active → Tombstoned/Quarantined → Purged` on Day 366).

---

### 4. High-Value (Should-Have) & Optional (Could-Have) Requirements
- **Should-Have**: Cohesive physics-based Liquid Glassmorphism UI across all routes (Light/Dark parity with reduced-motion & reduced-transparency accessibility); Dynamic session watermarking & sandboxed doc viewer; WhatsApp 24h CSW countdown, `<2h` priority lane, 1-click template recovery & 15–30s reply coalescer; Lite UEBA view-velocity scraping alerts; TRAI DLT / 140-series / calling-hour / CNAP guardrails + 75-day template decay warnings; Household & multi-programme deal modeling; Walk-in desk QR check-in (with write-only offline fair mode); Live call listen/whisper/barge & QA scorecards; Approved Knowledge & UGC-DEB Brochure Vault; 48h Stuck-Lead Radar.
- **Could-Have (Horizon 2)**: Selective (`>90s`) Indic/Hinglish call transcription, auto-notes & CCPA mis-selling phrase shield; Under-18 verifiable parental consent (Rule 10 / DigiLocker); Multi-campus/franchise tenant isolation; Fact-grounded after-hours AI pre-qualification; ERP/SIS connectors (Camu, Ken42, Tally); 72h DPB / 6h CERT-In breach-pack builder; Rule 4 Consent Manager adapter.

---

### 5. Success Criteria & Explicit Workspace Assumptions
- Zero raw PII emitted in counsellor API responses or client DOM payloads.
- All view/search/audio/export events write to append-only audit storage with India residency defaults.
- All 61 workspace skills (`npm run audit:skills`) and 99/99 hook/governance tests (`npm test`) remain green.
- **Current Repo Substrate**: `setup-antigravity` lifecycle hooks (`.antigravity/hooks.json`), Graphify AST graph (`.antigravity/graph.json`), Obsidian ADRs (`docs/adr/ADR-0001`–`0012`), and 61 skills remain active.
