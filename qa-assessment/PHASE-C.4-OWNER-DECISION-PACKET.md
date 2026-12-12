# AMBURAX G-POS — PHASE C.4 OWNER DECISION PACKET

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Retail & Garment Point of Sale) |
| **Document ID** | `AMB-PHASE-C4-OWNER-DECISION-PACKET` |
| **Decision Authority** | Project Owner |
| **Master Orchestrator** | AGENT 00 — Master Engineering Orchestrator |
| **Independent Reviewer** | ChatGPT |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Branch** | `feature/garment-product-flow` |
| **Baseline HEAD** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Date** | 2026-11-18 |
| **Release Verdict** | **NOT PRODUCTION READY — CONTROLLED REMEDIATION & OWNER DECISIONS REQUIRED** |

---

## 1. Executive Summary

This Owner Decision Packet consolidates the complete read-only Phase C.4 investigation across **Workstreams A through J** without modifying any application business logic, UI code, Prisma schema, migrations, GST calculations, `Store.nextBillSeq` (`CAP-02`), or Git history.

Completion of Phase C.3 live PostgreSQL 16 integration and Playwright E2E qualification **does NOT constitute production approval**. Alongside the previously known C.3 failures (`CONC-COMP-01`, `UI-ZOOM-01`, `UI-FORM-01`, `INT-POLICY-01`, `SEC-PRIV-01`, and fixture drift), our independent Workstream H & I code audits uncovered **new high-impact findings** that must enter controlled remediation:
- **`FIN-EXCH-01` / `FIN-EXCH-02` (CRITICAL / HIGH — Reopened from `FIN-DISTORT-01`):** `exchangeService.ts` still records full `newSale.totalMinor` payments instead of net settlement difference, ignores `lineDiscountMinor` on returned items, skips drawer sufficiency checks on net refunds, and never enqueues `SaleReturnCreated` to the outbox.
- **`FIN-RET-CONC-01` / `FIN-VOID-CONC-01` (HIGH / MEDIUM):** `returnService.ts`, `exchangeService.ts`, and `saleCancelService.ts` do not acquire `SELECT ... FOR UPDATE` on the parent `sales` row inside `db.$transaction`, leaving concurrent over-return and cancel-vs-return race windows open.
- **`OUTBOX-OPS-01` (HIGH):** Core outbox runner logic is unit-verified, but `OUTBOX-THROUGHPUT-BENCHMARK.md` contradicts actual `outboxDispatcher.ts` code (`MAX_ATTEMPTS = 8` vs `5`, no jitter, `batchSize = 20`, hardcoded `tenant_seq <= 20`), and live multi-worker soak testing, health probes, and dead-letter alerting are not yet production-ready.

### Companion Phase C.4 Deliverables
1. [`PHASE-C.4-REMEDIATION-PRIORITY-PLAN.md`](./PHASE-C.4-REMEDIATION-PRIORITY-PLAN.md) — Strictly ranked 8-tier plan with 11-field package specs & dependency DAG.
2. [`PHASE-C.4-FINANCIAL-INTEGRITY-REVIEW.md`](./PHASE-C.4-FINANCIAL-INTEGRITY-REVIEW.md) — Workstream H independent review & financial risk matrix.
3. [`PHASE-C.4-SECURITY-PRIVACY-REVIEW.md`](./PHASE-C.4-SECURITY-PRIVACY-REVIEW.md) — Workstream D audit (`SEC-PRIV-01`, `SEC-ENV-01`, `AMB-SEC-02`, `AMB-SEC-03`).
4. [`PHASE-C.4-PERFORMANCE-REMEDIATION-PLAN.md`](./PHASE-C.4-PERFORMANCE-REMEDIATION-PLAN.md) — Workstream G technical plan preserving `NFR-PERF-01: p95 < 350 ms`.
5. Source triage archives: [`PHASE-C.4-DEFECT-TRIAGE-REPORT.md`](./PHASE-C.4-DEFECT-TRIAGE-REPORT.md), [`PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md`](./PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md), [`PHASE-C.4-INTEGRATION-FAILURE-ANALYSIS.md`](./PHASE-C.4-INTEGRATION-FAILURE-ANALYSIS.md), [`PHASE-C.4-E2E-FAILURE-ANALYSIS.md`](./PHASE-C.4-E2E-FAILURE-ANALYSIS.md), [`PROJECT-ESTIMATION-DASHBOARD.md`](./PROJECT-ESTIMATION-DASHBOARD.md).

---

## 2. Preserved Historical Execution Baseline (Immutable)

All historical Phase C.2 / C.3 results are preserved verbatim; future remediation runs will be recorded as separate new entries.

| Test Category | Files / Specs | Passed | Failed | Skipped | Pass Rate |
| :--- | :---: | ---: | ---: | ---: | :---: |
| **Unit / Component (Phase C.2 Baseline)** | 155 | 1,416 | 0 | 0 | 100.00% |
| **PostgreSQL 16 Integration (Phase C.3)** | 70 | 898 | 10 | 0 | 98.90% (64/70 files) |
| **Playwright E2E Chromium (Phase C.3)** | 23 | 45 | 33 | 3 | 55.56% (7/23 specs; 0 HTTP 500/503s) |
| **Total** | **248** | **2,359** | **43** | **3** | — |

**Preserved Operational & Effort Milestones:**
- Demo data seed: **60/60** demo sales created (`+51` products, `+97` variants, `+17` customers, 108 variants normalized to `TAXABLE`).
- `CAP01-CHK-01` verified **11/11** targeted tests on live PG16 (`127.0.0.1:5434`, `amburax_test`).
- Reconciled Phase C.3 active + automated effort: **`282.83 min`** (`0.89 min` unit baseline recorded separately under Phase C.2; `40.86 min` Playwright browser runtime kept separate from `4.00 min` preliminary API check; `479.06 min` unattended idle; `762.00 min` calendar span with `+0.11 min` rounding/CLI overhead).
- `NFR-PERF-01` (`p95 < 350 ms`) remains **UNPROVEN** (`389 ms` modeled at 35 ms RTT exceeds target).
- `CAP-02`, CA GST approval (`TSK-018`), and Production Release (`TSK-015`) remain **STRICTLY BLOCKED**.

---

## 3. Repository & Change Protection Audit (§3)

Verified read-only at `2026-11-18`:
- **Canonical Repository:** `D:/amburax-projects/AMBURAX-PULSE/G-POS`
- **Branch:** `feature/garment-product-flow`
- **HEAD:** `b03c2e84030aec7f5311b40b5433a6937eea84fe`
- **External Backups Preserved:** `D:\AMBURAX-REPOSITORY-BACKUPS\G-POS\backup-20261115-193858` and `backup-phase-c-preflight` untouched.
- **Working Tree Inventory (23 Modified Tracked Files, 11 Untracked Paths — Zero Resets, Cleans, Commits, or Pushes):**

| Phase / Classification | Files | Purpose & Governance Posture |
| :--- | :--- | :--- |
| **Phase C Approved App & Security Implementation (9 modified, 1 untracked dir)** | `start-sync/route.ts`, `env.ts`, `request.ts`, `outboxRunner.ts`, `outboxWorker.ts`, `exchangeService.ts`, `returnService.ts`, `saleCancelService.ts`, `saleService.ts` (excl. line 810), `apps/web/src/app/api/v1/health/` | Owner-approved Phase C implementation (`CAP-01`, `SEC-BACKDOOR-01`, `AMB-SEC-01`, `AMB-SEC-04`, `BLK-OPS-01`, `INV-DEFECT-01`, `FIN-GHOST-01`, `RISK-AUD-01`, `BLK-OPS-02`). |
| **Phase C.3 Unapproved App Fix (`CAP01-CHK-01`, 1 line inside `saleService.ts`)** | `apps/web/src/server/sales/saleService.ts:810` | Restored `unitCostMinor: null` on outbound `SALE` stock movements to satisfy PG16 `CHECK` constraint. **Held untouched pending Owner Ratification (Workstream A).** |
| **Phase C.2 / C.3 Test & Harness Updates (10 modified, 8 untracked)** | `databaseUrl.ts`, `databaseUrl.test.ts` (Port 5434 Owner Option A), `docker-compose.yml`, `gstCheckoutAcceptance.test.ts`, `saleCancelSameDay.test.ts`, `saleVoidSync.test.ts`, `saleCancelService.test.ts`, `exchangeIdempotency.test.ts`, `barcodeSequence.test.ts`, `catalogSearch.test.ts`, `catalog_routes.test.ts`, `returnService.test.ts`, plus 8 Phase C unit test files (`cap01Scenarios`, `clientIpSecurity`, `exchangeSettlement`, `healthRoute`, `khataCancelReversal`, `outboxWorker`, `returnInventory`, `startSyncSecurity`). | Owner-authorized test mock corrections, Port `5434` guard, and Phase C verification tests. |
| **Documentation & QA Artifacts (1 modified, 2 untracked)** | `PROJECT-DOCUMENTATION/README.md`, `PROJECT-DOCUMENTATION/03-Architecture/05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md`, `qa-assessment/` | Complete Phase A–C.4 audit trail, logs, estimation dashboard, and decision packet. |
| **Auto-Generated Next.js File (1 modified — NOT Reverted)** | `apps/web/next-env.d.ts` | Auto-regenerated by `next dev` during Phase C.3 Playwright run on port 3001. Preserved untouched per §3.6. |

---

## 4. Workstream A — `CAP01-CHK-01` Owner Ratification Decision Memo

- **Change Under Review:** `apps/web/src/server/sales/saleService.ts:810` — changed `unitCostMinor: costByVariant.get(line.variantId) ?? null` to `unitCostMinor: null` on outbound `type: "SALE"` rows in `tx.stockMovement.createMany()`.
- **Source & Constraint Evidence:**
  - PostgreSQL constraint `stock_movements_unit_cost_check` (`apps/web/prisma/migrations/20261022144500_allow_opening_balance_unit_cost/migration.sql:7-21`) enforces that `unitCostMinor IS NULL` for all outbound movement types (`SALE`, `TRANSFER_OUT`, `RETURN`, `DAMAGE`) and allows non-null values **only** on inbound/valuation types (`RECEIPT`, `TRANSFER_IN`, `OPENING_BALANCE`, `ADJUSTMENT`, `STOCK_TAKE`).
  - Pre-CAP-01 `applyStockMovement()` always omitted `unitCostMinor` (leaving it `NULL`) on `SALE` movements. The Phase C CAP-01 rewrite inadvertently populated it, passing unit mocks (which don't enforce PG `CHECK` constraints) and failing immediately on live PG16 with `SQLSTATE 23514`.
- **Decision Memo Analysis:**
  1. **Why the change was necessary:** Without `unitCostMinor: null` on line 810, **every** checkout containing a costed SKU aborts with a PostgreSQL `CHECK` constraint violation (`23514`), making live POS sales impossible.
  2. **Financial & inventory behavior affected:** Restores exact pre-CAP-01 ledger contract where `stock_movements.unitCostMinor` records inbound acquisition cost (used to compute weighted average cost) while outbound sales never alter moving average cost.
  3. **Does it preserve cost pinning?** **YES.** `sale_items.unitCostMinor` (`saleService.ts:710`) continues to pin `costByVariant.get(line.variantId) ?? null` inside the same transaction. Profit/COGS margin and supplier-return valuation read `sale_items.unitCostMinor`, verified **11/11 PASS** in `costPinSupplierReturn.test.ts` on live PG16.
  4. **Are any side effects possible?** **None.** All 155 unit files (`1,416/1,416`) and `costPinSupplierReturn.test.ts` (`11/11`) confirm zero regressions.
  5. **Recommended Owner Decision:** **`RATIFY`** (retain `saleService.ts:810` as-is; close `CAP01-RATIFY-01`).

---

## 5. Workstream B — `CONC-COMP-01` Critical Checkout Race Executive Brief

*(Full line-by-line analysis, unified patch diff, and 5-scenario PG16 test design reside in [`PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md`](./PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md).)*

- **Priority:** **CRITICAL**
- **Root Cause:** Commit `59c48fb9` (`2026-11-13`) added `ensureTenantCompany()` (`apps/web/src/server/tenant/tenantCompany.ts:26-89`), performing an unsynchronized `findFirst` followed by `create` against `@@unique([tenantId, code])` (`schema.prisma:2172`, `code = "MAIN"`). Under concurrent first-ever checkouts, two requests race on `"MAIN"`, throwing `P2002` and cascading into `40P01` deadlocks (directly causing all 4 failures in `sales.test.ts` 4b/4c and `posSession.test.ts:694,716`).
- **Verification of All 9 Technical Dimensions:**
  1. **All 5 Callers Audited:** `saleService.ts:279` (outside tx), `storeSetup.ts:116` (**inside interactive `tx`**), `addStore.ts:61`, `khata/page.tsx:147`, `importService.ts:135`.
  2. **Interactive Transaction & `25P02` Safety:** A naive `try { create } catch (P2002)` fails inside `storeSetup.ts:116` because PostgreSQL marks the enclosing interactive transaction aborted (`SQLSTATE 25P02`) on unique violation. `INSERT INTO "companies" (...) VALUES (...) ON CONFLICT ("tenantId", "code") DO NOTHING` suppresses the exception inside PostgreSQL's executor — **zero `25P02` risk**.
  3. **Unique Constraint Semantics:** Targets exact schema index `("tenantId", "code")` (`@@unique([tenantId, code])`).
  4. **Tenant Isolation:** Scoped strictly by `tenantId`; tenants never conflict or observe each other's companies.
  5. **Idempotency:** Repeated or parallel calls return the exact single canonical `Company` row for `(tenantId, "MAIN")` (or existing first company if tenant already has one).
  6. **Lock Ordering & Deadlock Risk:** Acquires only a brief unique-index speculative insertion lock on `companies`, released before `createSale()` enters `inTransaction()` (`Customer -> Store -> StockLevel`), introducing **zero** lock-order cycle and eliminating the observed `40P01` cascade.
  7. **Company Defaults & Compatibility:** Preserves exact defaults (`code: "MAIN"`, `name: tenant.name`, `currency`, `isActive: true`) and existing store-linking semantics (`updateMany` where `companyId: null`).
- **5+ Database-Backed Regression Scenarios Prepared:** (1) 10x concurrent `ensureTenantCompany()` on blank tenant; (2) Concurrent first-ever `createSale()` with distinct keys; (3) Concurrent first-ever `createSale()` with identical idempotency key; (4) Concurrent `ensureTenantCompany()` inside interactive `db.$transaction` (`25P02` proof); (5) Concurrent multi-tenant creation isolation proof.
- **Recommended Owner Action:** **APPROVE minimal atomic concurrency fix** (held unapplied pending explicit Owner approval).

---

## 6. Workstream C — `INT-POLICY-01` Khata & Company Product Policy Options

**The Contradiction:**
- Original architectural contract (`saleService.ts:275-276` & `510-515`): *"An unmapped Store still sells as before; its sales simply carry no scope."* Attempting Udhar on an unmapped store returned `{ status: "validation_error", reason: "This store isn't linked to a company, so it can't give udhar." }` — asserted by `customerUdhar.test.ts:131, 274`.
- Commit `59c48fb9` (`2026-11-13`) inserted `ensureTenantCompany()` at `saleService.ts:278-292`, silently creating a default `Company` and linking ALL unmapped stores on the very first sale — making `saleService.ts:510-515` dead code and allowing Khata on stores that never underwent legal-entity setup.

### Option Comparison Matrix

| Evaluation Dimension | Option 1: Require Explicit Eligible Company Before Enabling Khata (Strict Store/Company Setup Gate) | **Option 2 (RECOMMENDED): Permit Ordinary Sales Without Company Creation; Require Explicit Company for Khata** | Option 3: Auto-Create & Auto-Link Default Company on First Sale (Retain Commit `59c48fb9` Behavior) |
| :--- | :--- | :--- | :--- |
| **Mechanism** | Block both Khata AND unmapped-store checkouts (or require explicit onboarding step creating & linking a `Company` before Khata module activates). | Remove lines `278-292` from `saleService.ts`. Ordinary Cash/UPI/Card sales succeed with `companyId: null`; Udhar/Khata fails closed (`saleService.ts:510-515`) until a `Company` is linked via onboarding (`storeSetup.ts`), `addStore.ts`, or `/khata` setup. | Keep `ensureTenantCompany()` in `saleService.ts:278-292` (hardened via `CONC-COMP-01`), remove dead code at lines `510-515`, update comment & `customerUdhar.test.ts`. |
| **Business Consequences** | Highest accounting discipline, but blocks quick-start retail trial/walk-in checkout if a shop hasn't finished company setup. | **Zero friction for ordinary walk-in retail billing**, while ensuring credit/receivables (Khata) are never issued without an explicit legal entity & currency scope. | Zero friction for both retail & Khata, but silently creates a placeholder `"MAIN"` legal entity during a cashier's checkout action without Owner awareness. |
| **Financial Integrity Implications** | Strongest legal-entity separation; zero unscoped sales. | **High integrity for Khata:** Every `khata_receivable_entries` row is guaranteed to belong to an Owner-configured `Company` (preventing cross-entity receivable contamination in multi-company tenants). | **Risky for multi-company garment businesses:** Auto-links *all* unmapped stores of a tenant (`updateMany({ where: { tenantId, companyId: null } })`) to `"MAIN"`, potentially attaching a sister-concern/franchise store to the wrong GST legal entity! |
| **Existing Customer Behavior** | Breaks legacy/seeded unmapped stores that ring up cash sales without a `Company`. | **100% backward compatible** with existing cash/UPI/card stores and matches original documented contract (`saleService.ts:275-276`, `customerUdhar.test.ts:131,274`). New onboarded stores already get a `Company` via `storeSetup.ts:116` & `addStore.ts:61`. | Changes documented contract silently; breaks `customerUdhar.test.ts` lines 131 & 274. |
| **Migration & Compatibility Risks** | Requires backfilling all legacy `companyId: null` stores before any sale can proceed. | **Minimal risk:** No data migration needed for existing cash stores; Khata setup screen (`/khata/page.tsx:147`) and store onboarding already provision a `Company` explicitly. | Risk of mis-linking unmapped stores in multi-company tenants; cannot easily un-link once `khata_receivable_entries` are posted under wrong `companyId`. |
| **Required Acceptance Tests** | Unmapped store rejected on checkout; mapped store succeeds on cash + Khata; multi-company isolation. | (1) Unmapped store succeeds on Cash/UPI/Card (`companyId: null`); (2) Unmapped store rejects Udhar with `"isn't linked to a company"` (`customerUdhar.test.ts:131,274`); (3) Store onboarded via `storeSetup.ts` / `addStore.ts` succeeds on Udhar immediately. | Update `customerUdhar.test.ts:131,274` to expect auto-link; add multi-company non-clobber guard test. |

**AGENT 00 Recommendation:** **Option 2** (Permit ordinary sales without auto-creating a `Company` inside `createSale()`; require an explicitly linked `Company` for Khata). *Product policy decision remains solely with the Project Owner.*

---

## 7. Workstreams D, E, F, G, H — Consolidated Executive Briefs

### 7.1 Workstream D — Security & Privacy (`PHASE-C.4-SECURITY-PRIVACY-REVIEW.md`)
- **`SEC-PRIV-01` (HIGH):** `searchCustomers()` (`customers.ts:137-145`) leaks `dueMinor` for up to 20 customers per keystroke to all POS roles via `GET /api/v1/customers`. `/till` (`CustomerPanel.tsx`) doesn't even render it. **Recommendation:** Remove `dueMinor` from `searchCustomers()` (restoring `customerUdhar.test.ts:153`) and expose selected-customer Khata balance solely via a role-gated endpoint `GET /api/v1/customers/[id]/khata-summary`.
- **`SEC-ENV-01` (HIGH):** Remove remaining legacy decryption fallbacks (`"amburax-pos-commerce-secret-key-32b"` and `DATABASE_URL`) from `commerce/crypto.ts:28` and `ai/aiKey.ts:24-27`, and validate `AI_KEY_ENCRYPTION_KEY >= 32` in `env.ts` in production.
- **`AMB-SEC-02` (HIGH):** Mask customer phones server-side across API/RSC payloads; replace unaudited client unmask toggle in `CustomerPhoneCell.tsx:22-45` with `OWNER`/`STORE_MANAGER`-only audited reveal endpoint.
- **`AMB-SEC-03` (HIGH):** Mask customer phones (`******1234`) by default in `escpos.ts:256`, `TaxInvoiceA4View.tsx:172-173`, and `ThermalPrinterModal.tsx:271`.

### 7.2 Workstream E — All 10 Integration Test Failures (`PHASE-C.4-INTEGRATION-FAILURE-ANALYSIS.md`)

| Group / File | Failing Tests | Official Classification | Root Cause & Exact Location | Minimal Remediation |
| :--- | :---: | :--- | :--- | :--- |
| `sales.test.ts` (4b, 4c) | 2 | **CONFIRMED APPLICATION BUG** | `CONC-COMP-01` (`tenantCompany.ts:38-78`) `P2002` + cascade `40P01` | Apply Workstream B atomic `ON CONFLICT DO NOTHING` fix. |
| `posSession.test.ts` (`:694, :716`) | 2 | **CONFIRMED APPLICATION BUG** | `CONC-COMP-01` (`tenantCompany.ts:38-78`) | Apply Workstream B atomic fix. |
| `customerUdhar.test.ts` (`:131, :274`) | 2 | **PRODUCT POLICY DECISION** | `INT-POLICY-01` (`saleService.ts:278-292` auto-links company) | Execute Owner decision on Workstream C (Option 2 restores both tests unchanged). |
| `customerUdhar.test.ts` (`:153`) | 1 | **PRODUCT POLICY DECISION / SECURITY-PRIVACY** | `SEC-PRIV-01` (`customers.ts:137-145` leaks `dueMinor` in search) | Execute Workstream D least-privilege fix (restores test unchanged). |
| `erpCatalog.test.ts` (`:61`) | 1 | **INVALID FIXTURE** | Test seeds non-GST tenant (`taxId: null`) post-commit `098aa123` | Seed GST tenant in Test 1 + add explicit non-GST test. |
| `erpKhata.test.ts` (`:125`) | 1 | **CLOCK/TIME DRIFT** | Line 107 hardcodes `due_date: "2026-10-25"` vs live `2026-11-18` clock | Use relative dates (`-10d` / `+30d`). |
| `gstSetup.test.ts` (`:48`) | 1 | **INVALID FIXTURE** | Line 10 passes Gujarat GSTIN (`24...`) for Maharashtra `Store A` post-commit `a1653e6f` | Use Maharashtra GSTIN (`27...`) + add negative cross-state test. |

### 7.3 Workstream F — All 33 Playwright E2E Failures (`PHASE-C.4-E2E-FAILURE-ANALYSIS.md`)

| Issue Cluster | Failures | App Defect vs Stale Test | Intended Behavior & Safe Remediation |
| :--- | :---: | :--- | :--- |
| **1. Global `html { zoom: 0.97 }` (`UI-ZOOM-01`)** | 9 | **CONFIRMED UI/CSS DEFECT** | `globals.css:5-9` shrinks `44px` controls to `42.67px` and skews geometry by 3%. **Remove global zoom**; never weaken 44px touch or viewport assertions. |
| **2. Login Missing `name` Attrs (`UI-FORM-01`)** | 11 | **HYBRID (Minor HTML Defect + Stale `/home` Test)** | Restore `name="email"` / `name="password"` in `LoginForm.tsx:214,237` (preserving autofill/a11y) AND align specs to intended `/dashboard`. |
| **3. Legacy `/home` vs `/dashboard` (`E2E-ROUTE-01`)** | 2 | **STALE TEST** | `/dashboard` is the verified intended route; update `catalog.spec.ts:10` & `dashboard.spec.ts:10` without altering app routing. |
| **4. Terminal Auto-Resume Race (`E2E-HELPER-01`)** | 5 | **STALE TEST HELPER** | `e2e/terminal.ts:88-89` races against `/till` auto-resuming an active shift; handle auto-resume state in helper. |
| **5. SessionPanel Quick Close (`E2E-DETAILS-01`)** | 2 | **STALE TEST (Financial Control)** | `SessionPanel.tsx:290-306` intentionally hides uncounted close inside `<details>` (`Quick close without counting`). **Preserve this financial safeguard**; expand `<summary>` in specs. |
| **6. UI Copy Drift (`E2E-COPY-01`)** | 3 | **STALE TEST** | `"Dashboard / Products"` breadcrumb & `"Offers & Counter Schemes"` F6 modal are intended copy; update assertions. |
| **7. Missing Tenant ID (`E2E-FIXTURE-01`)** | 1 | **INVALID FIXTURE** | Pass explicit `id` to `db.tenant.create()` in `e2e/customerProfile.spec.ts:35`. |

### 7.4 Workstream G — CAP-01 Performance (`PHASE-C.4-PERFORMANCE-REMEDIATION-PLAN.md`)
- **`NFR-PERF-01: p95 < 350 ms` is RETAINED UNCHANGED.** Modeled `389 ms` at 35 ms RTT (+ pre-tx queries = ~700 ms end-to-end) does **not** meet target.
- Optimization path (without modifying `Store.nextBillSeq` / CAP-02): (1) Co-locate compute & PG16 in same AZ (`RTT <= 2 ms`), (2) single-statement `UNNEST` batching for `stock_levels` + `avgCostMinor` return (`11 -> 7` in-tx RTTs), (3) parallel pre-tx auth/context queries, (4) `db.ts` production singleton & explicit pool limits, (5) prove via production-build (`next build && next start`) Scenarios S1–S4 reporting **p50, p95, p99**.

### 7.5 Workstream H — Financial Integrity (`PHASE-C.4-FINANCIAL-INTEGRITY-REVIEW.md`)
- **Critical Reopening:** `exchangeService.ts` (`FIN-EXCH-01`, `FIN-EXCH-02`) distorts till cash drawers by `totalReturnCreditMinor`, over-credits discounted bills by `lineDiscountMinor`, skips drawer cash checks on refund-difference exchanges, and omits `SaleReturnCreated` outbox events.
- **High Concurrency Gaps:** `returnService.ts`, `exchangeService.ts`, and `saleCancelService.ts` lack `SELECT ... FOR UPDATE` on `sales` inside `db.$transaction` (`FIN-RET-CONC-01`, `FIN-VOID-CONC-01`).
- **Ledger Consistency:** `INV-RACE-01` (Flipkart raw stock mutation) and `FIN-KHATA-DRIFT-01` (`getCustomerDue` bypassing `khata_receivable_entries`) require closure prior to go-live.

---

## 8. Workstream I — Outbox & Reliability Operational Readiness Review

AGENT 00 inspected `outboxWorker.ts` (154 lines), `outboxRunner.ts` (200 lines), and `outboxDispatcher.ts` (353 lines) against `OUTBOX-WORKER-VERIFICATION.md` and `OUTBOX-THROUGHPUT-BENCHMARK.md`:

| Operational Control | Actual Code Verification (`outboxWorker.ts`, `outboxRunner.ts`, `outboxDispatcher.ts`) | Production Readiness Status |
| :--- | :--- | :---: |
| **1. Retry & Exponential Backoff** | `MAX_ATTEMPTS = 8` (`outboxDispatcher.ts:27`); SQL backoff `LEAST(3600000, 30000 * POWER(2, attempts))` (`:188`) = 30s -> 60s -> 2m -> ... -> 1h ceiling. **Gap:** Zero jitter implemented (contradicting `OUTBOX-THROUGHPUT-BENCHMARK.md` §5.2 which falsely claims jitter & max 5 retries). | **PARTIAL** (Needs jitter + doc fix) |
| **2. Poison Messages & Dead-Lettering** | Permanent errors (`missing warehouse`, `missing valuation`, `fiscal year`, `UNSPECIFIED tax`, non-retryable `ErpError`) dead-letter on attempt 1 (`:315-323`); transient errors dead-letter at attempt 8; `lastError` scrubbed via `sanitizeText()` (`:229-232`). **Gap:** No alerting hook when `deadLettered > 0`; per-tenant head-of-line blocking (`blocked_tenants`, `:160-173`) pauses a tenant's subsequent events for up to ~3h while a single transient failure exhausts 8 retries. | **PARTIAL** (Needs DLQ alert & operator runbook) |
| **3. Duplicate Event Handling** | Deliberate **at-least-once** delivery (`:14-17`) with claim token guard `WHERE id = $1 AND attempts = $2 AND publishedAt IS NULL` (`:286`) so stalled workers cannot overwrite outcomes (`lostClaims` tracked). Downstream ERPNext adapters check existing invoice/bill keys. | **VERIFIED** (Code level) |
| **4. Multi-Worker Consumption** | `FOR UPDATE SKIP LOCKED` on physical `"outbox_events"` table (`:177-185`) prevents two workers claiming the same row; `LEASE_MS = 30_000` renewed every `HEARTBEAT_MS = 10_000` (`:66-88`). **Gap:** Hardcoded `WHERE a.tenant_seq <= 20` (`:170`) caps single-tenant batch claims at 20 regardless of `batchSize`; **never soak-tested with multiple live worker processes against PG16**. | **PARTIAL** (Needs live PG16 multi-worker soak test) |
| **5. Graceful Shutdown** | `SIGINT`/`SIGTERM` trigger `AbortController.abort()` (`outboxWorker.ts`), completing in-flight pass and calling `await db.$disconnect()` in `finally`. Verified in `outboxRunner.test.ts` (29 unit tests). | **VERIFIED** (Unit level) |
| **6. Database Availability Loss** | `outboxRunner.ts:168-174` catches pass errors, scrubs connection strings via `logError`, and backs off `DEFAULT_ERROR_BACKOFF_MS = 15_000` without crashing process. **Gap:** Untested against real PG connection drop/failover & Prisma pool reconnect. | **PARTIAL** (Needs DB failover drill) |
| **7. Recovery After Restart** | `attempts` and `nextAttemptAt` advance atomically at claim time (`:186-189`), so killed workers' leases expire naturally after `>= 30s` and events re-enter claim queue without manual intervention. | **VERIFIED** (Design & unit level) |
| **8. Heartbeat & Monitoring** | Emits 60s JSON heartbeat to stdout (`outboxWorker.ts`). **Gap:** No HTTP `/healthz` liveness endpoint, no Prometheus/CloudWatch metrics exporter, no queue-depth/oldest-event-age alerting, and no production container/supervisor manifest. | **NOT READY** |
| **9. Sustained Throughput (Simulated vs Production)** | `OUTBOX-THROUGHPUT-BENCHMARK.md` claims `53.8 events/s` (1 worker) and `185 events/s` (4 workers, `batchSize = 50`), **but its SQL/config snippets (`status = 'PENDING'`, `nextRetryAt`, `batchSize = 50`, `MAX_ATTEMPTS = 5`) do NOT match actual `outboxDispatcher.ts`**. Zero live sustained benchmark has been run against real PG16 + realistic ERPNext HTTP latency (`200–800 ms/call`). | **UNPROVEN IN PRODUCTION** |

**Workstream I Verdict:** The standalone worker architecture is well-engineered at the unit level, **but is NOT yet production-ready**. Measured throughput numbers in `OUTBOX-THROUGHPUT-BENCHMARK.md` must be treated as **unverified/stale simulations** until reconciled with actual `outboxDispatcher.ts` and proven in a live multi-worker PG16 soak test (`OUTBOX-OPS-01`).

---

## 9. Workstream J — Production Readiness Gap Analysis (§13)

> **FORMAL DECLARATION:** AMBURAX G-POS is **NOT PRODUCTION READY**. All 10 unresolved production blockers below remain open and strictly gate any AWS provisioning or production go-live.

| # | Production Blocker | ID / Ref | Current Evidence | Proposed Closure Criteria |
| :---: | :--- | :---: | :--- | :--- |
| **1** | **CAP-02 Bill Numbering Scalability** | `BLK-002` / `TSK-013B` | `saleService.ts:629-634` locks single `Store` row (`nextBillSeq`) for full checkout tx; caps single-store throughput under multi-till load. | Owner approves DEC-02 + External CA approves CGST Rule 46(b) compliance; implemented & stress-tested at 10+ concurrent tills/store. |
| **2** | **CA GST Statutory Approval** | `BLK-GST-01` / `TSK-018` | No Chartered Accountant review of MRP backward GST, apparel slab thresholds, exchange credit notes, or Rule 46(b) invoices. | Signed written compliance certificate from qualified Indian CA; all statutory findings closed. |
| **3** | **Customer PII & Security Gaps** | `SEC-PRIV-01`, `SEC-ENV-01`, `AMB-SEC-02`, `AMB-SEC-03` | `searchCustomers()` exposes `dueMinor`; hardcoded crypto fallback in `crypto.ts:28`; raw phone sent to browsers with unaudited toggle & printed on receipts. | All 4 security packages (Tier 2) implemented, RBAC/audit/masking verified via integration & E2E tests, zero hardcoded keys. |
| **4** | **Offline POS Checkout** | `BLK-UI-01` | `PosTerminal.tsx` shows "Offline Mode" UI but performs raw `fetch('/api/v1/sales')` without `offlineDb.ts` queueing. | IndexedDB offline checkout queue wired end-to-end with idempotent reconnect reconciliation proven in Playwright offline tests. |
| **5** | **Scanner & Keyboard Workflow Gaps** | `BLK-UI-02` | Hardware wedge scanner interceptor & F-key bindings live in `/till`, missing/incomplete in `/pos`. | Unified scanner & F-key bindings operational on active POS screen; verified by Playwright synthetic scanner tests. |
| **6** | **Connection-Pool Capacity** | `RISK-PERF-03` | `db.ts:28` omits production singleton caching; interactive tx pool sizing unverified under 500–1,000 terminal concurrency. | `db.ts` singleton fixed; explicit pool sizing + read/write pooling verified under S4 load test with `< 20 ms` pool wait and 0 `P2024` timeouts. |
| **7** | **Outbox Hosting & Monitoring** | `OUTBOX-OPS-01` | No production container/supervisor config, no `/healthz` or DLQ alerts, no jitter, and no live PG16 multi-worker soak test. | Multi-worker PG16 crash/failover soak test passed; DLQ alerting, jitter, liveness probe, and container spec certified (AWS deploy stays gated). |
| **8** | **Disaster Recovery & Backup Verification** | `BLK-DR-01` | Zero tested RDS PITR restore drills; `audit_logs` / `khata_receivable_entries` lack DB-level least-privilege `REVOKE UPDATE, DELETE`. | Staging PITR restore drill timed within RPO/RTO; PostgreSQL app role proven unable to `UPDATE`/`DELETE` append-only ledgers. |
| **9** | **Performance Acceptance (`NFR-PERF-01`)** | `PERF-GAP-01` | Modeled `389 ms` tx at 35 ms RTT fails `p95 < 350 ms`; local `next dev` ~600 ms is non-representative. | Co-located staging production build (`next build && next start`) passes S1–S4 with empirical **`p95 < 350 ms`** (p50/p95/p99 published). |
| **10** | **Integration & E2E Regression Closure (+ Financial Integrity)** | `CONC-COMP-01`, `FIN-EXCH-01/02`, `FIN-RET/VOID-CONC-01`, `E2E-UI-DRIFT-01`, `INT-DRIFT-01` | 10 PG16 integration failures, 33 Playwright E2E failures, plus newly audited `exchangeService.ts` cash-drawer distortion & missing parent-sale row locks. | **1,416+/1,416+** unit, **70/70** PG16 integration (100% pass), **23/23** E2E (78/78 non-opt-in pass), and all new financial concurrency suites 100% green. |

---

## 10. Consolidated Owner Decision Matrix (§16)

> **GOVERNANCE RULE:** Do **NOT** bundle unrelated decisions into one blanket approval. Each row below requires an explicit, independent Project Owner decision before AGENT 00 authorizes execution of that specific package.

| Package | Recommendation | Risk | Implementation Approval | Independent Owner Decision |
| :--- | :--- | :---: | :---: | :--- |
| **`CAP01-CHK-01`** | **RATIFY** existing `saleService.ts:810` (`unitCostMinor: null` on outbound `SALE` movements; cost pinning preserved on `sale_items.unitCostMinor`, verified 11/11 on PG16) | **Medium** (Critical if reverted) | **Owner Decision** | `[ ] RATIFY` / `[ ] REQUEST FURTHER INVESTIGATION` |
| **`CONC-COMP-01`** | **APPROVE** minimal atomic PostgreSQL concurrency fix (`INSERT ... ON CONFLICT ("tenantId", "code") DO NOTHING` in `tenantCompany.ts`) + 5-scenario PG16 concurrency suite | **Critical** | **Owner Approval** | `[ ] APPROVE` / `[ ] DEFER` |
| **`INT-POLICY-01`** | **SELECT OPTION 2:** Permit ordinary Cash/UPI/Card sales without auto-creating a `Company` during checkout; require explicit linked `Company` for Khata/Udhar (remove `saleService.ts:278-292`) | **High** | **Owner Decision** | `[ ] OPTION 1` / `[ ] OPTION 2 (Rec.)` / `[ ] OPTION 3` |
| **`SEC-PRIV-01`** | **APPROVE** least-privilege correction: remove `dueMinor` from `searchCustomers()` (`GET /api/v1/customers`); gate selected-customer balance behind authorized `GET /api/v1/customers/[id]/khata-summary` | **High** | **Owner Approval** | `[ ] APPROVE` / `[ ] MODIFY SCOPE` |
| **`E2E-UI-DRIFT-01`** | **APPROVE** fixing real UI defects (`UI-ZOOM-01` remove `html { zoom: 0.97 }` + `UI-FORM-01` restore `name` attrs in `LoginForm.tsx`) AND updating verified stale E2E expectations (`/dashboard`, helper, `<details>`, copy, fixture) without weakening any assertion | **Medium / High** | **Owner Approval** | `[ ] APPROVE UI FIXES + TEST UPDATES` / `[ ] SPLIT APPROVAL` |
| **`INT-DRIFT-01`** | **APPROVE** verified test-only fixture & clock corrections in `erpKhata.test.ts`, `erpCatalog.test.ts`, and `gstSetup.test.ts` (zero app changes) | **Medium** | **Scope Approval** | `[ ] APPROVE` / `[ ] DEFER` |
| **`PERF-GAP-01`** | **APPROVE SEPARATELY** after `CONC-COMP-01`: `db.ts` production singleton fix + `UNNEST` stock upsert batching + pre-tx read merge + co-located S1–S4 benchmark targeting immutable `p95 < 350 ms` (no CAP-02 / `nextBillSeq` changes) | **High** | **Separate Implementation Approval** | `[ ] APPROVE` / `[ ] HOLD UNTIL TIERS 1–5 CLOSE` |
| **Security Blockers (`SEC-ENV-01`, `AMB-SEC-02`, `AMB-SEC-03`)** | **APPROVE** prioritized remediation: remove legacy crypto key fallbacks & validate `AI_KEY_ENCRYPTION_KEY`; enforce server-side phone masking + manager-only audited reveal; mask phones on ESC/POS & A4 retail receipts | **High** | **Owner Approval** | `[ ] APPROVE ALL 3` / `[ ] APPROVE SELECTIVELY` |

### Additional Owner Decisions Surfaced by Independent Workstream H & I Audits (Separate Approvals)

| Additional Package | Recommendation | Risk | Implementation Approval | Independent Owner Decision |
| :--- | :--- | :---: | :---: | :--- |
| **`FIN-EXCH-01` / `FIN-EXCH-02`** (Reopened Exchange Net Settlement & Outbox) | **APPROVE URGENTLY:** Fix `exchangeService.ts` net payment vs return credit, subtract `lineDiscountMinor`, enforce drawer sufficiency on net refund, and enqueue `SaleReturnCreated` | **Critical** | **Separate Financial Business-Logic Approval** | `[ ] APPROVE` / `[ ] INVESTIGATE` |
| **`FIN-RET-CONC-01` / `FIN-VOID-CONC-01`** (Parent Sale Row Locking) | **APPROVE:** Add `SELECT ... FOR UPDATE` on `sales` inside `db.$transaction` in `returnService.ts`, `exchangeService.ts`, and `saleCancelService.ts` | **High** | **Separate Concurrency Approval** | `[ ] APPROVE` / `[ ] DEFER` |
| **`OUTBOX-OPS-01`** (Outbox Worker Operational Hardening) | **APPROVE** jitter, DLQ alerting hook, liveness probe, benchmark doc reconciliation, and live PG16 multi-worker soak test (zero AWS provisioning) | **High** | **Separate Operational Scope Approval** | `[ ] APPROVE` / `[ ] DEFER` |

---

**STOP GATE:** AGENT 00 halts here per Master Directive §17. Zero code, UI, schema, migration, test, or Git mutations have been made. Execution of any remediation package will begin only after the Project Owner returns explicit per-package decisions.

**Submitted by:**  
AGENT 00 — Master Engineering Orchestrator  
*(Independent Review Alignment: ChatGPT)*
