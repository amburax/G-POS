# AMBURAX G-POS

Multi-tenant Indian retail / garment / B2B-Khata POS. Next.js 16 (`apps/web`), React 19, Prisma 5, PostgreSQL 16, TypeScript strict.

## Workspace
- Work ONLY in `D:\AMBURAX-CURRENT-WORKING-PROJECTS\G-POS`, branch `dev`.
- Do NOT work in legacy copies: `D:\G-POS`, `D:\amburax-projects\G-POS` (+ `G-POS-session-6` worktree), `D:\PERSONAL-PROJECTS\G-POS`.

## Owner boundaries (never violate without explicit Owner approval)
1. No changes to CAP-02 / `Store.nextBillSeq` bill numbering (TSK-013B, awaits CA + Owner).
2. No changes to statutory GST rules (TSK-018, awaits CA certification): backward tax extraction, HSN apparel slabs 5%/12% at ₹1,000, Rule 46(b).
3. Do not revert Phase C / C.4 / C.5 fixes: `unitCostMinor: null` on outbound SALE stock movements, atomic `INSERT ... ON CONFLICT DO NOTHING` in `tenantCompany.ts`, INT-POLICY-01 Option 2, SEC-PRIV-01, SEC-ENV-01, AMB-SEC-02/03, FIN-EXCH-01/02, FIN-RET-CONC-01, FIN-VOID-CONC-01, SEC-CSV-01, SEC-HEAD-01, removal of `ui-zoom: 0.97`.
4. No production/AWS DB connections or deploys (TSK-015 blocked). Use synthetic data only (`owner@demo.amburax.test` / `Passw0rd!123`) against Docker `amburax-postgres` (`127.0.0.1:5434`).
5. Never commit `.env`, secrets, or `apps/web/next-env.d.ts` churn. Keep unit (`vitest.config.ts`), component (`vitest.component.config.ts`) and integration (`vitest.integration.config.ts`) suites isolated. Integration tests run against `amburax_test`, NEVER `amburax_identity`.
6. Money is integer minor units (`*Minor`, paise) everywhere.

## Commands (run from `apps/web`)
- Dev server: `npx next dev -p 3001 -H 127.0.0.1`
- Unit/DOM: `npm run test`
- Component: `npm run test:component` (capped at 2 workers)
- Integration: `npm run test:integration`
- E2E: `npx playwright test` (needs running server)
- Scoped typecheck preferred; full `tsc --noEmit` is very slow on Windows. Use `npm run build` for full-app type safety.

## Control center (tracker artifact `e853297f-14d6-4643-9999-7ab2655b9d7d`)
- Scope lives in `qa-assessment/modules.json`. Every change maps to one module there; ideas outside it go to the artifact's Parking lot (`data/team/parking`), never built without Owner OK. Tick a task only when a test or QA register verifies it.
- `npm run status` (also the Stop hook) writes `apps/web/.status/status.json` and `.status/sync/` docs from git and the suites' JSON reports. Never re-read QA registers just to report status.
- "Run the queue": read `data/team/commands`, take the oldest `Queued` row (it must name a module), set it `Running`, do it, then `Done`/`Failed` with `result` and `commit`. One row at a time. Push, deploy and destructive steps still need the Owner's yes in chat.
- While working, write `data/team/live/now` `{doing, module, state:"Working", at}`; set `state:"Idle"` when done.
- End every task with one sync: `npm run status`, then write changed `.status/sync/` docs to `data/team/status/now` and `data/team/modules/<id>`.
- Parallel lanes (`data/team/lanes`): one git worktree + one subagent per independent module, only when a queued "Start lane" row asks. Never for GST or CAP-02.
- `.claude/hooks/owner-guard.mjs` blocks edits to CAP-02 and statutory GST code. Only the Owner unlocks it, by creating `.claude/owner-unlock` (12 hours). Claude never creates, edits or deletes that file.

## Docs
- Open issues / blockers: `qa-assessment/OPEN-ISSUES-AND-BLOCKERS.md`, `docs/KNOWN_ISSUES.md`
- Phase D merge report: `qa-assessment/PHASE-D-DUKAN-V2-MERGE-REPORT.md`
- Some docs still cite the pre-move path `D:/amburax-projects/AMBURAX-PULSE/G-POS` and branch `feature/garment-product-flow`; the current path/branch are above.

## Known open items
Production-blocked on BLK-GST-01, BLK-002, BLK-PROD-01. Pre-release backlog: PERF-GAP-01, BLK-UI-01 (offline checkout queue), INV-RACE-01, KI-3, FIN-KHATA-DRIFT-01, RISK-PERF-03, BLK-DR-01.
Integration suite and full Playwright run have not been re-run on `dev` since the Phase D commits.
