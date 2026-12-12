# AMBURAX G-POS — PHASE C.4 DEFECT TRIAGE & REMEDIATION REPORT

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Multi-Tenant Retail & Garment POS) |
| **Authority** | AGENT 00 — Master Engineering Orchestrator |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Branch / HEAD SHA** | `feature/garment-product-flow` @ `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Date** | 2026-11-18T11:15:00+05:30 |
| **Phase Status** | **PHASE C.4 TRIAGE COMPLETE — REMEDIATION PROPOSALS SUBMITTED FOR OWNER REVIEW** |
| **Governance Compliance** | Zero application edits in C.4 · Zero schema/GST/CAP-02 changes · Zero commits/pushes · Zero production activity |

---

## 1. Repository & Phase C.3 Change Audit

### 1.1 Canonical Git Baseline Verification
- **Branch:** `feature/garment-product-flow`
- **HEAD Commit:** `b03c2e84030aec7f5311b40b5433a6937eea84fe` (`fix(pos): extend interactive transaction timeout for remote database latency`)
- **Working Tree Summary (`git status --porcelain=v2` / `git diff --stat`):** `23` modified tracked files (`+1,415 / -1,109` lines, including CRLF->LF normalization in 4 test files), `11` untracked files/directories (`qa-assessment/`, `apps/web/src/app/api/v1/health/`, 8 Phase C unit test files, and `PROJECT-DOCUMENTATION/03-Architecture/05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md`).
- **Blocked Surfaces Verified Untouched:** `apps/web/prisma/schema.prisma`, `apps/web/prisma/migrations/*`, `apps/web/src/server/sales/billNumber.ts`, `apps/web/src/server/tax/*`, `apps/web/src/server/sales/saleTotals.ts`.

### 1.2 Complete Inventory of Phase C.3 Changes (Distinct From Approved Phase C / C.2 Scope)

| File Path | Category | Change Made During Phase C.3 | Authorization / Review Status |
| :--- | :--- | :--- | :---: |
| `apps/web/src/server/sales/saleService.ts` (line 810) | **Application Source** | Changed `unitCostMinor: costByVariant.get(line.variantId) ?? null` to `unitCostMinor: null` on outbound `type: "SALE"` `stock_movements` rows to resolve PostgreSQL check constraint `stock_movements_unit_cost_check`. | **UNAUTHORIZED IN C.3 — HELD FOR OWNER RATIFICATION (see §1.3)** |
| `apps/web/src/test-integration/databaseUrl.ts` | **Test Configuration** | Enforced approved Option A host (`localhost`/`127.0.0.1`), port `5434`, and database `amburax_test`. | **Owner Authorized (Option A)** |
| `apps/web/src/test/databaseUrl.test.ts` | **Unit Test** | Updated URL resolver tests to verify port `5434` and loopback guard (14/14 PASS). | **Owner Authorized (Option A)** |
| `docker-compose.yml` (line 28) | **Local Dev Config** | Bound Docker Postgres strictly to `127.0.0.1:${POSTGRES_PORT:-5434}:5432` instead of `0.0.0.0`. | **Owner Authorized (Option A)** |
| `apps/web/src/test-integration/barcodeSequence.test.ts` | **Integration Test** | Replaced `await db.$disconnect()` in `afterAll` with `await resetDatabase()` for shared-worker pool safety (7/7 PASS). | **Minimal Test-Only Fix** |
| `apps/web/src/test-integration/catalogSearch.test.ts` | **Integration Test** | Set helper `page()` default `limit = 30` to test page size 30 rather than `CATALOG_SEARCH_LIMIT = 2000` (3/3 PASS). | **Minimal Test-Only Fix** |
| `apps/web/src/test-integration/catalog_routes.test.ts` | **Integration Test** | Wrapped standalone script in Vitest `describe`/`it`, added DB seeding + `taxId: "27AAPFU0939F1ZV"` for GST taxable variants (4/4 HTTP suites PASS). | **Minimal Test-Only Fix** |
| `apps/web/src/test-integration/returnService.test.ts` | **Integration Test** | Added `db.stockLevel.deleteMany` to teardown, seeded `stockLevel` (`quantity: 8`) matching `stockMovement`, updated cross-tenant message to `"Original sale not found."` (13/13 PASS). *(Note: editor write converted CRLF->LF, accounting for `715+-` in `git diff --stat`.)* | **Minimal Test-Only Fix** |
| `apps/web/next-env.d.ts` (lines 3–4) | **Generated Config** | Auto-updated by `next dev` during E2E run (`./.next/types/...` -> `./.next/dev/types/...`). | **Side-Effect of `next dev` (safe to revert on clean build)** |
| `amburax_test` DB (disposable container only) | **Container State** | Applied missing column `outbox_events."failureCode"` matching committed migration `20261030004500_add_outbox_failure_code`; enabled `RETAIL` capability + normalized 108 seeded demo variants for E2E. | **Disposable Local Test DB Only (Zero Repo/Prod Impact)** |
| `qa-assessment/*` | **Documentation** | Added `PHASE-C.3-INTEGRATION-E2E-EXECUTION-REPORT.md`, `PROJECT-ESTIMATION-DASHBOARD.md`, updated `MASTER_AGENT_TASK_REGISTER.md` & `OPEN-ISSUES-AND-BLOCKERS.md`. | **Required C.3 Deliverables** |

### 1.3 Forensic Review of Application Change in `apps/web/src/server/sales/saleService.ts`

- **Exact Code Location:** `apps/web/src/server/sales/saleService.ts`, lines 796–814 (`movementRows` construction for `tx.stockMovement.createMany`).
- **What Changed:** Line 810 was changed from `unitCostMinor: costByVariant.get(line.variantId) ?? null` (written during Phase C CAP-01 rewrite) to `unitCostMinor: null`.
- **Database Constraint Evidence:** Verified verbatim in committed migration `apps/web/prisma/migrations/20261022144500_allow_opening_balance_unit_cost/migration.sql` (lines 7–21):
  ```sql
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_unit_cost_check"
    CHECK (
      ("unitCostMinor" IS NULL) OR (
        ("unitCostMinor" >= 0) AND (
          type = ANY (ARRAY[
            'RECEIPT'::"StockMovementType",
            'TRANSFER_IN'::"StockMovementType",
            'OPENING_BALANCE'::"StockMovementType",
            'ADJUSTMENT'::"StockMovementType",
            'STOCK_TAKE'::"StockMovementType"
          ])
        )
      )
    );
  ```
- **Technical Necessity:**
  1. In pre-CAP-01 HEAD (`b03c2e84`), `saleService.ts` called `applyStockMovement()` with `type: "SALE"` and **did not pass `unitCostMinor`** (leaving it `NULL`). Cost pinning on sales is stored exclusively on `sale_items."unitCostMinor"` (preserved intact at `saleService.ts:710`), **not** on `stock_movements`.
  2. Phase C's CAP-01 `movementRows` inadvertently populated `unitCostMinor` on `type: "SALE"` stock movements. Offline Vitest unit mocks did not evaluate PostgreSQL `CHECK` constraints, so the bug was invisible until live PostgreSQL 16 execution of `costPinSupplierReturn.test.ts` (which sells a variant with non-null `costPriceMinor`), triggering PostgreSQL error `23514` (`violates check constraint "stock_movements_unit_cost_check"`).
  3. Without `unitCostMinor: null` on `type: "SALE"` movements, **every real sale of any costed product fails at the PostgreSQL database layer**.
- **Regression Coverage:**
  - `apps/web/src/test-integration/costPinSupplierReturn.test.ts`: **11 / 11 PASSED** (explicitly verifies `saleItem.unitCostMinor` cost pinning and supplier return cost attribution).
  - `apps/web/src/test-integration/sales.test.ts`: 42/44 passed (zero constraint errors); `orders.test.ts` (81/81), `pricing.test.ts` (52/52), `seedDemo.ts` (60/60 live sales), and live browser `POST /api/v1/sales` (`201 Created`).
- **Recommendation:** **RATIFY & RETAIN** line 810 (`unitCostMinor: null`) as a mandatory CAP-01 bugfix restoring exact parity with pre-CAP-01 `applyStockMovement` behavior and PostgreSQL constraint `stock_movements_unit_cost_check`. Not modified or reverted in Phase C.4.

---

## 2. Executive Defect Triage Summary (All Outstanding C.3 Failures)

Full forensic analysis is provided in the companion Phase C.4 deliverables:
- **CONC-COMP-01 Patch & Concurrency Design:** [`PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md`](./PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md)
- **All 10 Integration Failures (6 Files):** [`PHASE-C.4-INTEGRATION-FAILURE-ANALYSIS.md`](./PHASE-C.4-INTEGRATION-FAILURE-ANALYSIS.md)
- **All 33 Playwright E2E Failures (15 Specs):** [`PHASE-C.4-E2E-FAILURE-ANALYSIS.md`](./PHASE-C.4-E2E-FAILURE-ANALYSIS.md)

### Master Root-Cause Rollup

| Root Cause Cluster | Impacted Tests | Classification | Introducing Commit / Evidence | Owner Decision Required? |
| :--- | :---: | :--- | :--- | :---: |
| **`CONC-COMP-01`: `ensureTenantCompany()` race** | **4 integration** (`sales.test.ts` ×2, `posSession.test.ts` ×2) | **Actual Application Defect** | Commit `59c48fb9` (`2026-11-13`) — unsynchronized `findFirst` + `create` against `@@unique([tenantId, code])` | **YES — Approve proposed patch** |
| **`UI-ZOOM-01`: Global `html { zoom: 0.97 }`** | **9 E2E** (`login.spec.ts` ×6, `ux.spec.ts` ×1, `payment-click-repro.spec.ts` ×2) | **Actual Application UI/CSS Defect** | Commit `f26e57f5` (`2026-11-14`) in `apps/web/src/app/globals.css:6` shrinks `44px` targets to `42.67px` and skews `getBoundingClientRect` vs `scrollHeight` by 3% | **YES — Approve removing global CSS zoom** |
| **`UI-FORM-01`: Missing `name` attr on login inputs + `/home` -> `/dashboard`** | **13 E2E** (`customers` ×3, `inventory-adjustments` ×4, `inventory-receipts` ×3, `inventory` ×1, `catalog` ×1, `dashboard` ×1) | **Hybrid:** Missing `name="email"`/`name="password"` in `LoginForm.tsx:214,237` (minor HTML/a11y defect) + **Stale Test Expectation** (`/home` intentionally replaced by `/dashboard`) | `apps/web/src/app/(app)/home` does not exist; `LoginForm.tsx:252` comment explicitly expects `name` attribute | **Approve `name` attr restoration + E2E `/dashboard` alignment** |
| **`E2E-HELPER-01`: `openShift()` DOM-detach race & collapsed `<details>`** | **7 E2E** (`till-interaction` ×4, `payment-click-repro` ×2, `till-journey` ×1) | **Stale Test Expectation / Helper Race** | `e2e/terminal.ts:88-89` clicks terminal picker that detaches when `/till` auto-resumes an active shift; `SessionPanel.tsx:290-306` moved `Close shift` inside `<details>` | No (Test-only fix) |
| **`E2E-COPY-01`: Copy / Fixture drift** | **4 E2E** (`catalog-redesign` ×1, `create-new-shop` ×1, `full-shop-operations` ×1, `customerProfile` ×1) | **3 Stale Test Expectations + 1 Invalid Fixture** | Breadcrumb `"Dashboard / Products"` vs `"Catalog"`; F6 modal `"Offers & Counter Schemes"` vs `"Active Offers..."`; `customerProfile.spec.ts:35` omits required `Tenant.id` | No (Test-only fix) |
| **`INT-POLICY-01`: Unmapped store auto-company contradiction** | **2 integration** (`customerUdhar.test.ts` lines 131 & 274) | **Product Policy Contradiction / Stale Test** | Commit `59c48fb9` (`2026-11-13`) added `ensureTenantCompany()` to `saleService.ts:279`, contradicting comment at `saleService.ts:275-276` and dead-coding line 510 | **YES — Confirm intended product contract** |
| **`SEC-PRIV-01`: `dueMinor` exposed in general `searchCustomers()`** | **1 integration** (`customerUdhar.test.ts` line 153) | **Product / Privacy Policy Conflict** | Commit `9ee5de25` (`2026-11-14`) intentionally wired `dueMinor` into `searchCustomers()` (`customers.ts:137-145`) without updating privacy test | **YES — Confirm privacy vs POS UX policy** |
| **`INT-DRIFT-01`: Stale GST / ERP catalog fixtures** | **2 integration** (`erpCatalog.test.ts` ×1, `gstSetup.test.ts` ×1) | **Stale Test Expectation / Invalid Fixture** | Commits `098aa123` (`2026-10-30`, allow `UNSPECIFIED` for non-GST shops) & `a1653e6f` (`2026-10-25`, refuse out-of-state GSTIN `24...` for `MH` store) | No (Test-only fix) |
| **`INT-CLOCK-01`: Hardcoded invoice due date** | **1 integration** (`erpKhata.test.ts` line 125) | **Clock / Date Issue** | `erpKhata.test.ts:107` hardcodes `due_date: "2026-10-25"` (past due on `2026-11-18` in `khataService.ts:253`) | No (Test-only fix) |

---

## 3. Performance Reconciliation: 389 ms vs 350 ms Target

### 3.1 Explicit Gap Identification (No Sugar-Coating)
- **Target (`NFR-PERF-01` in `PRODUCT-REQUIREMENTS-AND-GAP-REPORT.md:108`):** `POST /api/v1/sales` end-to-end API **p95 < 350 ms**.
- **CAP-01 Modeled Remote Measurement (`CAP-01-PERFORMANCE-VERIFICATION.md:66`):** **389 ms** interactive transaction duration for a 10-line / 4-unique-variant cart at simulated 35 ms cross-network cloud RTT (`11 statements × 35 ms + 4 ms DB execution = 389 ms`, down from 1,593 ms baseline — a 75.6% improvement).
- **Live C.3 Development Measurement (`task-5719.log`, `next dev` Turbopack + local Docker PG16 on Windows virtiofs):** `POST /api/v1/sales` returned `201 Created` in **600 ms** (`application-code: 583ms`) and **639 ms** (`application-code: 582ms`).

### 3.2 Engineering Reconciliation
1. **At 35 ms DB RTT, CAP-01 alone DOES NOT meet the 350 ms p95 target:** `389 ms` is **+39 ms (+11.1%) above 350 ms** for the database transaction *alone*, before adding HTTP parsing, session auth, pre-transaction reads (`store`, `cashier`, `membership`, `tenant`, `variants`), and JSON serialization (~50–90 ms additional).
2. **Why Local C.3 Showed ~600 ms:** The C.3 browser run executed against `next dev` (unoptimized Turbopack dev server) + Docker Desktop on Windows virtiofs where a single fsync costs ~50–150 ms. It is **not** a valid production latency benchmark, only a functional `201 Created` verification.
3. **Concrete Architectural Path to Achieve `< 350 ms` p95 in Production:**
   - **Lever 1 (Deployment Topology — Highest Impact):** Co-locate AWS ECS/EC2 compute and PostgreSQL RDS in the **same AWS Availability Zone** (`RTT ≈ 1–2 ms` instead of `35 ms` cross-region/serverless Neon RTT). At `2 ms` RTT, CAP-01's 11 statements take **`22 ms` transit + `4 ms` DB = `26 ms`**, leaving >300 ms headroom for HTTP/auth/pre-reads — comfortably beating **< 350 ms p95**!
   - **Lever 2 (Optional CAP-01b Micro-Optimization — Zero Schema Change):** Replace the `for (const variantId of sortedUniqueVariants)` loop (4 round-trips for a 4-variant cart at `saleService.ts:729-752`) with a single `UNNEST($1::text[], $2::int[])` atomic upsert CTE. That cuts remote statements from **11 -> 8** (`8 × 35 ms + 4 ms = 284 ms`), bringing transaction duration under 350 ms **even on high-latency 35 ms links**.
   - **Lever 3 (CAP-02 — Blocked on Owner/CA):** Eliminating `Store.nextBillSeq` hot-row serialization is still required so p95 does not queue behind sibling tills during peak multi-till traffic (10 tills/store).

---

## 4. Security Review & C.3 Exposure Audit

### 4.1 Existing Security Blockers Retained (Unchanged & Active)
All previously logged security blockers remain active in `OPEN-ISSUES-AND-BLOCKERS.md`:
- **`SEC-ENV-01` (HIGH):** Hardcoded fallback secret in `commerce/crypto.ts` if `ENCRYPTION_KEY` is undefined.
- **`AMB-SEC-02` (HIGH):** Unmasked customer phone numbers sent to cashier browsers (`CustomerPhoneCell.tsx` interactive unmask).
- **`AMB-SEC-03` (HIGH):** Unmasked customer phone numbers printed on ESC/POS thermal receipts (`escpos.ts`) and A4 invoices (`TaxInvoiceA4View.tsx`).

### 4.2 Security Evidence & New Finding From Phase C.3 Live Execution
- **Verified Passing Security Controls in Live C.3 Execution:**
  - `security.spec.ts`: **5 / 5 PASS** (HttpOnly session cookie unreadable by JS, zero `tenantId` sent by browser, zero credentials/DB strings in HTML source, tenant-scoped POS reads, logout terminates API access).
  - `negative.spec.ts`: **8 / 8 PASS** (all POS endpoints refuse unauthenticated callers with 401).
  - `pos-terminal.spec.ts`: **5 / 5 PASS** (pairing response leaks no extra credentials; `tenantId` in POST body ignored).
  - `returnService.test.ts`: **13 / 13 PASS** (Phase C `AMB-SEC-04` cross-tenant 404 oracle removal verified against live PostgreSQL).
  - `tenantIsolation.test.ts` (**26/26**), `catalogIsolation.test.ts` (**14/14**), `wholesaleCustomer.test.ts` (**34/34**), `authA12A14.test.ts` (**12/12**) — **100% PASS**.
- **Newly Surfaced Privacy/Security Policy Finding (`SEC-PRIV-01` — MEDIUM):**
  - Failure #2 of `customerUdhar.test.ts:153` revealed that commit `9ee5de25` (`2026-11-14`) added `dueMinor` to every hit returned by general `searchCustomers()` (`apps/web/src/server/sales/customers.ts:137-145`).
  - **Risk:** Any cashier or browser session querying `/api/v1/customers?q=...` receives outstanding customer credit/Khata debt balances for up to 20 matching customers **before selecting a customer**, weakening least-privilege financial data minimization (original privacy invariant tested by `customerUdhar.test.ts:150`).
  - **Action:** Logged as `SEC-PRIV-01` for Owner policy decision: either (a) restrict `dueMinor` to explicit customer selection (`getCustomerDue` / `getCustomerDetail`) and manager/authorized POS roles, OR (b) formally accept POS search debt visibility as intended UX and update `customerUdhar.test.ts:153`.

---

## 5. Summary of Proposals Awaiting Project Owner Sign-Off

Execution is **STOPPED** per Phase C.4 mandate. Please review and authorize any/all of the following remediation packages:

1. **Ratify `CAP01-CHK-01` (`saleService.ts:810`):** Retain `unitCostMinor: null` on outbound `SALE` stock movements (mandatory for PostgreSQL `stock_movements_unit_cost_check`).
2. **Approve `CONC-COMP-01` Patch (`PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md`):** Authorize atomic `ON CONFLICT DO NOTHING` fix in `tenantCompany.ts` + new concurrency integration test.
3. **Decide Product Policies on 2 Contradictions:**
   - **Policy A (`INT-POLICY-01`):** Should `createSale()` auto-create/link a `Company` for unmapped stores (`saleService.ts:278-292`, commit `59c48fb`), OR fail closed on unmapped stores as older `customerUdhar.test.ts:123,269` expects?
   - **Policy B (`SEC-PRIV-01`):** Should general `searchCustomers()` return `dueMinor` (commit `9ee5de25`), OR omit `dueMinor` until a customer is selected?
4. **Approve `UI-ZOOM-01` & `UI-FORM-01` UI Fixes:** Remove global `html { zoom: 0.97 }` in `apps/web/src/app/globals.css:6` (fixes 9 E2E failures & restores 44px WCAG touch targets) and add `name="email"` / `name="password"` to `LoginForm.tsx:214,237`.
5. **Approve Test-Only Alignment Bundle:** Update stale `/home` -> `/dashboard` E2E routes, `e2e/terminal.ts` auto-resume helper, `<details>` quick-close click, copy-drift assertions, `customerProfile.spec.ts` `Tenant.id`, `erpKhata.test.ts` relative due date, `erpCatalog.test.ts` GST tenant, and `gstSetup.test.ts` Maharashtra GSTIN (`27...`).
