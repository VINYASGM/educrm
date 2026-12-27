# Context & Workspace Environment

## Environment Specifications
- **Operating System**: Windows 11 (AMD64)
- **Shell**: Windows PowerShell 5.1 / cmd.exe
- **Project Root**: `c:\Users\Vinyas G M\OneDrive\Desktop\educmr`
- **Antigravity Customization Root**: `.agents/` (primary) & `.antigravity/` (hooks/scripts/graph mirror)
- **Node.js**: v22.20.0
- **Python**: 3.13.7

## Active Project: EduCRM
- **Direction**: Direction A — Zero-Exfiltration Fortress CRM (India Higher-Ed, Online-Degree Agencies, EdTech & Coaching).
- **Strategic Pillars**: (1) Containment Without Friction, (2) Unified 7-Channel Gateway & Household Timeline, (3) Pass-Through Unit-Economics Transparency.
- **Current Stage**: **All 9 E2E test-report issues remediated & locally verified (pending cloud redeploy).** Backend: `typecheck`/`build` exit `0`, **184/184** unit/API tests pass (`--exclude tests/db.integration.test.ts`; live PG integration requires `TEST_DATABASE_URL`). Frontend: `typecheck`/`build`/`lint:ui` exit `0`, **79/79** tests pass, `vite.config.ts` defaults production builds to `VITE_API_MODE=live`, bundle code-split (`index` `373.17 kB`). Currently deployed endpoints (`educrm.vinyas-devarmane5.workers.dev` & `educrm-api-ckca.onrender.com`) still serve the **previous** build until redeployed.
- **Tracking Docs**: [PRD.md](file:///c:/Users/Vinyas%20G%20M/OneDrive/Desktop/educmr/PRD.md), [TRD.md](file:///c:/Users/Vinyas%20G%20M/OneDrive/Desktop/educmr/TRD.md), [Architecture.md](file:///c:/Users/Vinyas%20G%20M/OneDrive/Desktop/educmr/Architecture.md), [ToDo.md](file:///c:/Users/Vinyas%20G%20M/OneDrive/Desktop/educmr/ToDo.md), [State.md](file:///c:/Users/Vinyas%20G%20M/OneDrive/Desktop/educmr/State.md).

## Workspace Substrate (`setup-antigravity`)
- **Skills**: 61 active skills in `.agents/skills/` (`npm run audit:skills`: 0 errors, 0 warnings).
- **Hooks**: `branch-guard`, `shell-sandbox`, `lint-enforcer`, `knowledge-injector`, `goal-pr-creator`, `security-guard` (99/99 tests passing via `npm test`).
- **Memory Substrate**: `.antigravity/graph.json` (`1365` nodes, `2768` edges, `79` communities), `docs/architecture/` (`1444` notes + `graph.canvas`), `docs/adr/` (`ADR-0001`–`0012`).
