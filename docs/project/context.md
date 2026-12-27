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
- **Current Stage**: **Live demo pushed to `origin/feat/initial-educrm` (`a1df673`, `8b59999`) — all 9 E2E issues remediated, per-role `scrypt` Email/Password login + optional Passkeys, streamlined `README.md`, and `tech-stack/` UML docs.** Backend: `typecheck`/`build` exit `0`, **188/188** unit/API tests pass (`--exclude tests/db.integration.test.ts`). Frontend: `typecheck`/`build`/`lint:ui` exit `0`, **79/79** tests pass, `vite.config.ts` defaults production builds to `VITE_API_MODE=live`. Render & Cloudflare auto-deploy from `VINYASGM/educrm` (`feat/initial-educrm`).
- **Tracking Docs**: [PRD.md](PRD.md), [TRD.md](TRD.md), [Architecture.md](Architecture.md), [ToDo.md](ToDo.md), [State.md](State.md), [tech-stack/README.md](../../tech-stack/README.md).

## Workspace Substrate (`setup-antigravity`)
- **Skills**: 61 active skills in `.agents/skills/` (`npm run audit:skills`: 0 errors, 0 warnings).
- **Hooks**: `branch-guard`, `shell-sandbox`, `lint-enforcer`, `knowledge-injector`, `goal-pr-creator`, `security-guard` (99/99 tests passing via `npm test`).
- **Memory Substrate**: `.antigravity/graph.json` (`1365` nodes, `2768` edges, `79` communities), `docs/architecture/` (`1444` notes + `graph.canvas`), `docs/adr/` (`ADR-0001`–`0012`).
