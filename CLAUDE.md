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
- E2E: `E2E_BASE_URL=http://127.0.0.1:3001 E2E_PASSWORD='Passw0rd!123' npx playwright test` (needs the running dev server; `localhost` can miss a server bound to 127.0.0.1). About 25-40 min; run it in the background and nothing heavy alongside, or logins slow past the test timeouts.
- Full typecheck: `npm run typecheck` (0 errors, 1,791 files). About 100 s cold and 20 s warm (incremental), measured 2026-12-24. Give it a 5-minute timeout or run it in the background.

## Control center: "G-POS control" artifact `2cffe4d0-8cad-4f07-80be-cfdc3d46f640`
- The Owner manages the project from this page: Map, Growth (marketing journey and marketplace channels), Work (outbox and jobs), Talk, Decisions, Quality, Scope. Its protocol is the project skill `gpos-control`. Use it for every message from the page and for every sync.
- Scope and the feature map live in `qa-assessment/modules.json`: one task per feature, with `be/ui/test` evidence. Owner decisions, risks, stages, the demo walk-through, Do-next items and the parking lot live in `qa-assessment/control-data.json`. Every change maps to one module. Proposed features (`prop`) and parking items are never built without the Owner's OK. Tick a task only when a test or QA register verifies it.
- `npm run status` (also the Stop hook) writes `apps/web/.status/status.json` and the page's documents. End every task with one sync: `--plan`, then `db_write_files`, then `--ack` (see the skill). Never re-read QA registers just to report status.
- Push, deploy, destructive steps, GST and CAP-02 still need the Owner's yes in chat, even when a page job asks.
- Parallel lanes: one git worktree and one subagent per independent module, only when the Owner asks. Never for GST or CAP-02.
- The older tracker `e853297f-14d6-4643-9999-7ab2655b9d7d` (Data type) is superseded. Do not sync to it.
- `.claude/hooks/owner-guard.mjs` blocks edits to CAP-02 and statutory GST code. Only the Owner unlocks it, by creating `.claude/owner-unlock` (12 hours). Claude never creates, edits or deletes that file.

## Docs
- Open issues / blockers: `qa-assessment/OPEN-ISSUES-AND-BLOCKERS.md`, `docs/KNOWN_ISSUES.md`
- Phase D merge report: `qa-assessment/PHASE-D-DUKAN-V2-MERGE-REPORT.md`
- Some docs still cite the pre-move path `D:/amburax-projects/AMBURAX-PULSE/G-POS` and branch `feature/garment-product-flow`; the current path/branch are above.

## Known open items
Production-blocked on BLK-GST-01, BLK-002, BLK-PROD-01. Fixed 2026-12-26: BLK-UI-01 (offline queue on /till and /pos), INV-RACE-01 and KI-3 (Flipkart orders reserve stock and become sales at dispatch), FIN-KHATA-RET-01 (D-10: a return comes off the udhar first). Built 2026-12-26 from Owner decisions D-11 to D-17: Flipkart sales keep both numbers (G-POS bill + Flipkart invoice), per-channel stock scope and price, a MARKETPLACE payment method kept out of till counts, cancellation after dispatch returned when the parcel is back, a manager PIN sends a refused offline bill at the price paid, and a shift can't close with offline bills unsent without a manager PIN. Open: PERF-GAP-01 (local estimate p95 190 ms at 2 ms RTT, 1,056 ms at 35 ms, 26 round trips per checkout; needs co-location and a staging benchmark, see `apps/web/scripts/bench/checkout-latency.ts`), MKT-03 (stock push worked out but not sent), staging restore drill for BLK-DR-01 (local drill passed, see `docs/release/RESTORE_DRILL_RUNBOOK.md`).
Last full runs on `dev`, 2026-12-26: unit 1,499, component 187, integration 984, Playwright 81 passed / 3 skipped by design, typecheck 0 errors, production build passes.
