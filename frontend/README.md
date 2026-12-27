# EduCRM Frontend

React 19 + TypeScript + Vite 6 + Tailwind CSS v4 frontend for EduCRM (Zero-Exfiltration, DPDP-Ready Omnichannel Admissions CRM).

## Local setup & scripts

- `vite.config.ts` defaults `VITE_API_MODE` to `mock` in `npm run dev` (zero backend required) and `live` in `npm run build`.
- In dev with a local backend, run `$env:VITE_API_MODE="live"; npm run dev` (PowerShell) or `VITE_API_MODE=live npm run dev` (macOS/Linux); Vite proxies `/api` to `http://127.0.0.1:4000`.

| Script | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite dev server on `:5173` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Typecheck + production bundle (`dist/`) |
| `npm test` | Vitest suite (`12` test files) |
| `npm run lint:ui` | UI accessibility & hygiene check (`../scripts/ui-lint-hook.js`) |

## Folder Map

| Path | Responsibility |
| :--- | :--- |
| `worker/` & `functions/` | Cloudflare Workers Static Assets entrypoint & same-origin `/api/*` proxy (forwards cookies & SSE unbuffered) |
| `public/` | Static assets, `_headers` (CSP), `_redirects`, `theme-init.js` (no student PII assets) |
| `tokens/` | W3C DTCG 2025.10 design token sources (`primitive`, `semantic.light`, `semantic.dark`) |
| `src/app/` | Router (`RequireAuth` + `RequireRole`), lazy routes, `AppContext`, error boundaries |
| `src/styles/` | CSS `@layer` cascade, Liquid Glass optics (`glass.css`), focus-visible & reduced-motion rules |
| `src/types/` | Branded zero-exfiltration types (`OpaqueLeadToken`, `MaskedPhone`, `MaskedEmail`) & domain schemas |
| `src/lib/` | Pure helpers: `liquidOptics`, `springPhysics`, `dpdp`, `webauthn`, `authNavigation`, SMS counter, timers, `cn()` |
| `src/hooks/` | Shared React hooks (`useLiquidSurface`, `useKeyboardShortcuts`, `useUrlState`, `useLiveTimer`, `useReducedMotion`) |
| `src/services/` | Live API client (`apiClient.ts`) & zero-cost mock fixtures (`src/services/mock/`) |
| `src/components/ui/` | Accessible glass primitives (`Button`, `Badge`, `GlassSelect`, `LiquidBackdrop`, `Toast`, `WatermarkOverlay`, etc.) |
| `src/components/layout/` | Role-adaptive slim left rail, `48px` global bar, Security Posture Pill, `UserMenu` |
| `src/features/auth/` | `LoginPage` (`Email & Password | Passkey (Optional)` toggle + first-passkey bootstrap UI) |
| `src/features/command/` | Inline `⌘ K` search bar & floating results panel |
| `src/features/queue/` | Ranked Focus Queue, SLA / WA `<2h` filters, `TriPaneWorkspace` |
| `src/features/timeline/` | Unified 7-channel chronological feed & inline no-download audio player |
| `src/features/composer/` | Contextual composer (WA 24h CSW + template recovery, DLT SMS counter, amber Internal Note) |
| `src/features/inspector/` | Collapsible right rail (masked contact, Blind Add Alt #, DPDP consent, household, vault, watermarked docs) |
| `src/features/softphone/` | Floating WebRTC softphone bar + TL listen/whisper/barge badge |
| `src/features/disposition/` | 2-click post-call disposition drawer + `10s` Undo |
| `src/features/walkin/` | Mobile-first Walk-In Desk QR form, multilingual DPDP notice, offline queue |
| `src/features/pipeline/` | Dual-view Pipeline: Action Table default + toggleable Kanban Board |
| `src/features/calendar/` | Callback schedule, video slots, Walk-In QR launcher, leave buddy-coverage |
| `src/features/analytics/` | TL/Manager dashboards: Live Floor Pulse, 48h Stuck-Lead Radar, CPA funnel |
| `src/features/security/` | Devices & Passkeys, 4h Failover Pass, DPDP Rule 8(3) ledger, UEBA radar, Audit Log explorer |
| `tests/` | Unit & component tests (SMS counter, timers, DPDP guard, optics, springs, WebAuthn, LoginPage) |

## Invariants
- UI components accept only branded `OpaqueLeadToken`, `MaskedPhone`, and `MaskedEmail` types—never raw PII fields.
- Live mode starts empty with zero fixture leakage and hydrates strictly from the backend API.
- No `transition: all`, no `outline: none` without `:focus-visible`, no zoom lock, no blocking `onPaste`, no click handlers on `<div>`/`<span>` (`scripts/ui-lint-hook.js`).
