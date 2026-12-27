# EduCRM Frontend Skeleton

Directory scaffold for the EduCRM frontend (Zero-Exfiltration, DPDP-Ready Omnichannel Admissions CRM).

See the active 5-part implementation plan for detailed specs, contracts, visual tokens, and verification gates.

## Folder Map

| Path | Owning Part | Responsibility |
| :--- | :--- | :--- |
| `public/` | Part 1 | Static assets and self-hosted font/icon files (no student PII assets). |
| `tokens/` | Part 1 | W3C DTCG 2025.10 design token sources (`primitive.tokens.json`, `semantic.light.tokens.json`). |
| `src/app/` | Part 1 | Router configuration, route guards (role-based), shell layout, error boundaries, providers. |
| `src/styles/` | Part 1 | CSS `@layer` cascade (`reset`, `tokens`, `base`, `utilities`), focus-visible & reduced-motion rules. |
| `src/types/` | Part 1 | Branded zero-exfiltration types (`OpaqueLeadToken`, `MaskedPhone`, `MaskedEmail`) and domain schemas. |
| `src/lib/` | Part 1 | Pure helpers: GSM-7/Unicode SMS counter, SLA/CSW timers, formatting, `cn()`, URL query state helpers. |
| `src/hooks/` | Part 1–2 | Shared React hooks (`useKeyboardShortcuts`, `useUrlState`, `useLiveTimer`, `useAuditLog`, `useReducedMotion`). |
| `src/services/` | Part 1 | Pluggable 7-channel, auth/passkey, DPDP ledger, and append-only audit adapter interfaces. |
| `src/services/mock/` | Part 1 | Zero-cost sandbox fixtures (explicitly labelled demo data) and in-memory audit emitter. |
| `src/components/ui/` | Part 1 | Accessible headless/styled primitives (`Button`, `Badge`, `Chip`, `Input`, `Tabs`, `Drawer`, `Dialog`, `Popover`, `Tooltip`, `Skeleton`, `Toast`, `WatermarkOverlay`). |
| `src/components/layout/` | Part 1 | Role-adaptive slim left rail (`60/224px`), `48px` global action bar, Security Posture Pill, Demo Role Switcher. |
| `src/features/command/` | Part 1 | `⌘ K` Command Palette (scoped search emitting audit events, quick navigation & actions). |
| `src/features/queue/` | Part 2 | Ranked Focus Queue pane (`288px`), SLA / WA `<2h` filters, `J`/`K` stepping. |
| `src/features/timeline/` | Part 2 | Unified 7-channel chronological feed, day grouping, inline no-download audio player mock. |
| `src/features/composer/` | Part 2 | Contextual composer (WA 24h CSW + template recovery, SMS DLT/GSM-7 counter, Email, Chat, amber Internal Note). |
| `src/features/inspector/` | Part 2 | Collapsible right rail (`308px`): masked contact, Blind Add Alt #, consent/minor badges, household links, approved fee co-pilot, watermarked docs. |
| `src/features/softphone/` | Part 3 | Persistent dockable floating WebRTC softphone strip + TL listen/whisper/barge badge. |
| `src/features/disposition/` | Part 3 | Non-blocking slide-over 2-click post-call disposition drawer + `10s` Undo. |
| `src/features/walkin/` | Part 3 | Mobile-first (`320–390px`) Walk-In Desk QR form, multilingual DPDP Rule 3 notice, offline write-only queue. |
| `src/features/pipeline/` | Part 4 | Dual-view Pipeline: virtualized fast Action Table default + toggleable Kanban Board. |
| `src/features/calendar/` | Part 4 | Callback schedule, video slots, Walk-In QR launcher, leave buddy-coverage UI. |
| `src/features/analytics/` | Part 4 | TL/Manager dashboards: Live Floor Pulse, 48h Stuck-Lead Radar, CPA funnel SVG. |
| `src/features/security/` | Part 4 | Device/IP registry, 4h Emergency Failover Pass, DPDP Rule 8(3) ledger, Lite UEBA radar, live Audit Log explorer. |
| `tests/` | Part 5 | Unit tests for SMS counter, timers, masking types, queue ranking, and E2E/a11y smoke specs. |

## Invariants
- UI components accept only branded `OpaqueLeadToken`, `MaskedPhone`, and `MaskedEmail` types—never raw PII fields.
- Every view/search/call/doc-preview/stage-change emits an append-only audit entry through `src/services/`.
- No `transition: all`, no `outline: none` without `:focus-visible`, no zoom lock, no blocking `onPaste`, no click handlers on `<div>`/`<span>` (`scripts/ui-lint-hook.js`).
