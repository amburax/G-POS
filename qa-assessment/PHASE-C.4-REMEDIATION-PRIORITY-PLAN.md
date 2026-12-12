# AMBURAX G-POS — PHASE C.4 REMEDIATION PRIORITY PLAN

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Retail & Garment Point of Sale) |
| **Document ID** | `AMB-PHASE-C4-REMEDIATION-PLAN` |
| **Authority** | Project Owner |
| **Master Orchestrator** | AGENT 00 — Master Engineering Orchestrator |
| **Independent Reviewer** | ChatGPT |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Branch / Baseline HEAD** | `feature/garment-product-flow` @ `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Date** | 2026-11-18 |
| **Execution Posture** | **PLANNING & APPROVAL PHASE ONLY — ZERO APPLICATION, UI, SCHEMA, OR TEST CHANGES EXECUTED** |

---

## 1. Strict Prioritization Order & Dependency Graph

All remediation packages are ranked strictly in the Project Owner's mandated priority sequence (Master Directive §14):

1. **Tier 1 — Financial & Checkout Concurrency Correctness** (`CAP01-CHK-01`, `CONC-COMP-01`, `FIN-EXCH-01`/`02`, `FIN-RET-CONC-01`/`FIN-VOID-CONC-01`)
2. **Tier 2 — Security & Privacy** (`SEC-PRIV-01`, `SEC-ENV-01`, `AMB-SEC-02`, `AMB-SEC-03`)
3. **Tier 3 — Inventory, Returns, Exchanges & Khata Integrity** (`INT-POLICY-01`, `INV-RACE-01`, `FIN-KHATA-DRIFT-01`, `FIN-RET-KEY-01`)
4. **Tier 4 — Genuine User-Facing UI & E2E Defects** (`UI-ZOOM-01`, `UI-FORM-01`, `E2E-UI-DRIFT-01` test alignment)
5. **Tier 5 — Integration Fixture & Test Reliability** (`INT-DRIFT-01`)
6. **Tier 6 — Performance Optimization** (`PERF-GAP-01`, `RISK-PERF-03`)
7. **Tier 7 — Outbox Operational Readiness** (`OUTBOX-OPS-01`)
8. **Tier 8 — Remaining Production-Readiness Requirements** (`BLK-UI-01`, `BLK-UI-02`, `BLK-002`/`CAP-02`, `BLK-GST-01`, `BLK-DR-01`, `BLK-PROD-01`)

### Package Dependency DAG

```mermaid
flowchart TD
    T1A["Tier 1A: CAP01-CHK-01 Ratification"] --> T1B["Tier 1B: CONC-COMP-01 Atomic Fix"]
    T1B --> T1C["Tier 1C: FIN-EXCH-01/02 & FIN-RET/VOID-CONC-01"]
    T1B --> T3A["Tier 3A: INT-POLICY-01 Khata Policy"]
    T2A["Tier 2A: SEC-PRIV-01 Search Debt Removal"] --> T3C["Tier 3C: FIN-KHATA-DRIFT-01 Ledger Alignment"]
    T3A --> T3C
    T2B["Tier 2B: SEC-ENV-01 Crypto Fallbacks"] --> T8F["Tier 8: BLK-PROD-01 Production Gate"]
    T2C["Tier 2C: AMB-SEC-02 & AMB-SEC-03 Phone Masking"] --> T4C["Tier 4C: E2E Spec Alignment"]
    T4A["Tier 4A: UI-ZOOM-01 Remove html zoom:0.97"] --> T4C
    T4B["Tier 4B: UI-FORM-01 Login name attrs"] --> T4C
    T1B --> T5["Tier 5: INT-DRIFT-01 Integration Fixtures"]
    T3A --> T5
    T2A --> T5
    T1B --> T6["Tier 6: PERF-GAP-01 & RISK-PERF-03"]
    T6 --> T8F
    T7["Tier 7: OUTBOX-OPS-01 Worker Ops Readiness"] --> T8F
    T1C --> T8F
    T3B["Tier 3B: INV-RACE-01 Flipkart Ledger"] --> T8F
    T4C --> T8F
    T5 --> T8F
    T8A["Tier 8A: BLK-UI-01 Offline POS & BLK-UI-02 Scanner"] --> T8F
    T8B["Tier 8B: BLK-002 CAP-02 & BLK-GST-01 CA Sign-off"] --> T8F
    T8C["Tier 8C: BLK-DR-01 Backup & DR Verification"] --> T8F
```

---

## 2. Detailed Remediation Package Specifications

Every package below specifies all 11 required governance attributes (Master Directive §15). Effort estimates assume one experienced full-stack/database engineer executing against the existing local PG16 (`127.0.0.1:5434`) and Chromium test harness, excluding Owner review latency and external CA turnaround.

---

### TIER 1 — FINANCIAL & CHECKOUT CONCURRENCY CORRECTNESS

#### Package 1.1 — `CAP01-CHK-01` (Ratification of Outbound `SALE` Movement Cost Fix)
- **Finding ID:** `CAP01-CHK-01` (tracked as `CAP01-RATIFY-01`)
- **Severity:** **MEDIUM** (Governance ratification; CRITICAL if reverted)
- **Exact Files & Locations:** `apps/web/src/server/sales/saleService.ts:810`, `apps/web/src/server/sales/saleService.ts:710`, `apps/web/prisma/migrations/20261022144500_allow_opening_balance_unit_cost/migration.sql:7-21`
- **Evidence & Root Cause:** During Phase C.3 live PG16 testing (`costPinSupplierReturn.test.ts`), PostgreSQL rejected `unitCostMinor != null` on `type = 'SALE'` `stock_movements` via `CHECK` constraint `stock_movements_unit_cost_check`. Phase C.3 restored `unitCostMinor: null` on line 810 while retaining cost pinning on `sale_items.unitCostMinor` (line 710). Change exceeded test-only C.3 authorization and requires formal Owner ratification.
- **Recommended Fix:** **RATIFY & RETAIN** the existing 1-line fix at `saleService.ts:810` (zero further code edits).
- **Files Expected to Change:** None (already applied in working tree; governance status updated on ratification).
- **Regression Tests:** Already verified 11/11 in `apps/web/src/test-integration/costPinSupplierReturn.test.ts` and 19/19 in `apps/web/src/test/cap01Scenarios.test.ts`.
- **Risk & Dependencies:** Zero risk on ratification. Reverting breaks all live PostgreSQL checkouts for costed SKUs. Prerequisite for all downstream PG16 runs.
- **Estimated Engineering Effort:** **0.25 hours** (documentation/register update only; assumes immediate ratification).
- **Required Approval:** **Project Owner Decision (RATIFY vs INVESTIGATE)** — independent approval.
- **Closure Criteria:** Project Owner records formal `RATIFIED` decision; `costPinSupplierReturn.test.ts` remains 11/11 PASS on PG16.

---

#### Package 1.2 — `CONC-COMP-01` (Atomic Tenant Company Creation)
- **Finding ID:** `CONC-COMP-01`
- **Severity:** **CRITICAL**
- **Exact Files & Locations:** `apps/web/src/server/tenant/tenantCompany.ts:26-89`; callers: `saleService.ts:279`, `storeSetup.ts:116` (inside interactive `tx`), `addStore.ts:61`, `khata/page.tsx:147`, `importService.ts:135`; schema: `apps/web/prisma/schema.prisma:2172` (`@@unique([tenantId, code])`).
- **Evidence & Root Cause:** Commit `59c48fb9` (`2026-11-13`) introduced unsynchronized `findFirst` + `create` in `ensureTenantCompany()`. Concurrent first-ever checkouts race on `@@unique([tenantId, code])` (`"MAIN"`), throwing Prisma `P2002` and causing cascade `40P01` deadlocks in live PG16 (`sales.test.ts` 4b/4c, `posSession.test.ts:694,716`). Inside `storeSetup.ts:116` interactive `tx`, catching `P2002` still aborts PostgreSQL with `25P02`.
- **Recommended Fix:** Replace check-then-create with atomic `INSERT INTO "companies" (...) VALUES (...) ON CONFLICT ("tenantId", "code") DO NOTHING` followed by canonical lookup (`findFirst` by `tenantId`), preserving existing `updateMany` store linking (or scoped per `INT-POLICY-01` decision). Full unified diff in `qa-assessment/PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md`.
- **Files Expected to Change:** `apps/web/src/server/tenant/tenantCompany.ts`; new test `apps/web/src/test-integration/tenantCompanyConcurrency.test.ts`.
- **Regression Tests:** 5 PG16 concurrency scenarios (`PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md` §7) + full re-run of `sales.test.ts` and `posSession.test.ts`.
- **Risk & Dependencies:** Low risk; preserves 6-level lock hierarchy (`Customer -> Store -> StockLevel`); eliminates `25P02` in `storeSetup.ts`. Blocks `sales.test.ts` (2), `posSession.test.ts` (2), and `PERF-GAP-01` concurrency load testing.
- **Estimated Engineering Effort:** **3–4 hours** (implementation 1h, 5-case PG16 concurrency suite 1.5h, full verification 1h; assumes no schema change).
- **Required Approval:** **Project Owner Approval (Business-Logic Patch)** — independent approval.
- **Closure Criteria:** 5/5 new PG16 concurrency scenarios pass; `sales.test.ts` and `posSession.test.ts` pass 100%; 0 `P2002`/`40P01`/`25P02` errors under 10x concurrent burst.

---

#### Package 1.3 — `FIN-EXCH-01` & `FIN-EXCH-02` (Exchange Net Settlement, Discount Credit & Outbox Parity)
- **Finding ID:** `FIN-EXCH-01` (reopened from `FIN-DISTORT-01`), `FIN-EXCH-02`
- **Severity:** **CRITICAL** (`FIN-EXCH-01`), **HIGH** (`FIN-EXCH-02`)
- **Exact Files & Locations:** `apps/web/src/server/sales/exchangeService.ts:100-206`, `apps/web/src/server/sales/saleService.ts:535-668`, `apps/web/src/server/pos/cashRegister.ts:42-104`, `apps/web/src/server/sales/saleTotals.ts:154-156`.
- **Evidence & Root Cause:** Independent Workstream H audit (`PHASE-C.4-FINANCIAL-INTEGRITY-REVIEW.md` §2.3) discovered:
  1. `exchangeService.ts:166-180` passes `payment: { method }` to `createSale()`, recording a `SalePayment` for 100% of `newSale.totalMinor` while creating 0 `SaleReturnPayment` rows — overstating `expectedDrawerCash` by `totalReturnCreditMinor` on every exchange and skipping drawer sufficiency checks when `netDifferenceMinor < 0` (`expectedDrawerCash` is imported on line 8 and unused).
  2. `exchangeService.ts` imports `enqueueOutboxEvent` (line 5) but never enqueues `SaleReturnCreated` for the returned items, leaving ERPNext without a Credit Note.
  3. `exchangeService.ts:112,136` computes credit from gross `saleItem.lineTotalMinor` instead of `saleItem.lineTotalMinor - saleItem.lineDiscountMinor`, over-crediting discounted bills.
- **Recommended Fix:**
  1. Subtract `saleItem.lineDiscountMinor` when computing `itemRefundMinor` (matching `returnService.ts:174`).
  2. Record accurate net settlement tender: apply return credit against replacement sale (via explicit net payment amount / `SaleReturnPayment` offset or `exchangeCreditMinor` settlement parameter in `createSale()`), enforce `lockSession` + `expectedDrawerCash` check when `netDifferenceMinor < 0` and `method === "CASH"`, and verify `expectedDrawerCash` delta equals exact physical cash change.
  3. Enqueue `SaleReturnCreated` (with `amburaxExchangeId` link) inside `tx` so ERPNext posts both the credit note and replacement invoice.
- **Files Expected to Change:** `apps/web/src/server/sales/exchangeService.ts`, `apps/web/src/server/sales/saleService.ts` (net exchange credit support if needed), `apps/web/src/test/exchangeSettlement.test.ts`, new PG16 integration test `apps/web/src/test-integration/exchangeFinancialIntegrity.test.ts`.
- **Regression Tests:** PG16 tests covering `new > return`, `new < return` (including `CASH_SHORT` rejection), `new == return`, discounted original bill, `expectedDrawerCash` reconciliation, and outbox event presence (`SaleReturnCreated` + `SaleCompleted`).
- **Risk & Dependencies:** Medium-High implementation risk (touches cash register accounting & ERP outbox contract). Depends on `CAP01-CHK-01` & `CONC-COMP-01`. Must not alter GST tax formulas.
- **Estimated Engineering Effort:** **6–8 hours** (design & implementation 3.5h, cash register & ERP outbox verification 2h, PG16 integration suite 2h; assumes no Prisma schema change is required to record net `SalePayment` / `SaleReturnPayment`).
- **Required Approval:** **Project Owner Approval (Financial Business Logic)** — separate approval.
- **Closure Criteria:** All 6 PG16 exchange financial integrity scenarios pass; `expectedDrawerCash` matches physical net cash to the paisa across all 3 settlement directions; `SaleReturnCreated` + `SaleCompleted` both enqueued atomically.

---

#### Package 1.4 — `FIN-RET-CONC-01` & `FIN-VOID-CONC-01` (Parent Sale Locking for Returns, Exchanges & Voids)
- **Finding ID:** `FIN-RET-CONC-01`, `FIN-VOID-CONC-01`
- **Severity:** **HIGH** (`FIN-RET-CONC-01`), **MEDIUM** (`FIN-VOID-CONC-01`)
- **Exact Files & Locations:** `apps/web/src/server/sales/returnService.ts:146-217`, `apps/web/src/server/sales/exchangeService.ts:71-145`, `apps/web/src/server/sales/saleCancelService.ts:44-116`.
- **Evidence & Root Cause:** `returnService.ts:146` runs at `READ COMMITTED` (despite comment claiming `Serializable`) with no `SELECT ... FOR UPDATE` on `sales`; `exchangeService.ts:71` and `saleCancelService.ts:44` check returnable quantities / `status === COMPLETED` / `returns.length === 0` outside `db.$transaction`. Concurrent returns, concurrent return+exchange, or concurrent cancel+return can both pass guards and double-refund / double-restore inventory.
- **Recommended Fix:** Inside `db.$transaction` in all three services, execute `SELECT "id", "status" FROM "sales" WHERE "id" = $1 AND "tenantId" = $2 FOR UPDATE` FIRST, then re-verify `status === 'COMPLETED'`, existing return quantities, and `returns.length === 0` under that lock before writing `SaleReturn` / `VOIDED` / stock movements.
- **Files Expected to Change:** `apps/web/src/server/sales/returnService.ts`, `apps/web/src/server/sales/exchangeService.ts`, `apps/web/src/server/sales/saleCancelService.ts`, new PG16 concurrency tests in `apps/web/src/test-integration/returnService.test.ts` and `saleCancelConcurrency.test.ts`.
- **Regression Tests:** Parallel `Promise.all` PG16 tests: (a) double `createReturn` with distinct keys, (b) `createReturn` + `processExchange`, (c) `cancelSale` + `createReturn`, (d) double `cancelSale`.
- **Risk & Dependencies:** Low risk; `sales` lock precedes `stock_levels` (`variantId ASC`) and `pos_sessions`, introducing zero cycle with `createSale()` (which never locks an existing `sales` row). Pairs cleanly with Package 1.3.
- **Estimated Engineering Effort:** **4–5 hours** (code locking + re-checks 2h, 4 concurrency PG16 tests 2.5h).
- **Required Approval:** **Project Owner Approval (Financial Concurrency Logic)**.
- **Closure Criteria:** All 4 concurrent race scenarios produce strict mutual exclusion (exactly 1 winner, 0 double refunds, 0 double stock increments, 0 deadlocks).

---

### TIER 2 — SECURITY & PRIVACY

#### Package 2.1 — `SEC-PRIV-01` (Remove `dueMinor` from General Customer Search; Role-Gated Selected Khata Lookup)
- **Finding ID:** `SEC-PRIV-01`
- **Severity:** **HIGH**
- **Exact Files & Locations:** `apps/web/src/server/sales/customers.ts:104-146`, `apps/web/src/app/api/v1/customers/route.ts:13-32`, `apps/web/src/app/(app)/pos/CustomerPicker.tsx:13,205,332,516-519`, `apps/web/src/app/(app)/pos/PosTerminal.tsx:913`, `apps/web/src/test-integration/customerUdhar.test.ts:151-153`.
- **Evidence & Root Cause:** Commit `9ee5de25` added `getCustomersDueBatch()` into `searchCustomers()`, leaking up to 20 customers' Khata debt per keystroke to any cashier/staff member before selection (`PHASE-C.4-SECURITY-PRIVACY-REVIEW.md` §2). Breaks `customerUdhar.test.ts:153`.
- **Recommended Fix:** Remove `getCustomersDueBatch()` and `dueMinor` from `searchCustomers()` (`customers.ts:137-145`). Add a role-gated single-customer endpoint `GET /api/v1/customers/[id]/khata-summary` invoked by `PosTerminal.tsx` / `CustomerPicker.tsx` only after explicit customer selection and role authorization.
- **Files Expected to Change:** `apps/web/src/server/sales/customers.ts`, new `apps/web/src/app/api/v1/customers/[id]/khata-summary/route.ts`, `apps/web/src/app/(app)/pos/CustomerPicker.tsx`, `apps/web/src/app/(app)/pos/PosTerminal.tsx`, `apps/web/src/client/pos/posApi.ts`, unit/integration RBAC tests.
- **Regression Tests:** `customerUdhar.test.ts:153` passes unchanged; new RBAC integration tests verify `GET /api/v1/customers` omits `dueMinor`, `SALES_REP` receives `403` on `/khata-summary`, authorized cashier/manager/owner receives selected customer's balance only.
- **Risk & Dependencies:** Low risk; removes 2 SQL queries per search keystroke. Coordinates with `FIN-KHATA-DRIFT-01` (Tier 3.3) so `/khata-summary` reads authoritative `khata_receivable_entries`.
- **Estimated Engineering Effort:** **4–5 hours** (API + service 2h, POS client wiring 1.5h, RBAC tests 1.5h).
- **Required Approval:** **Project Owner Approval** — independent approval.
- **Closure Criteria:** `searchCustomers()` never returns `dueMinor`; `customerUdhar.test.ts:153` passes without weakening; unauthorized roles cannot query customer debt.

---

#### Package 2.2 — `SEC-ENV-01` (Remove Legacy Hardcoded & `DATABASE_URL` Crypto Fallbacks)
- **Finding ID:** `SEC-ENV-01`
- **Severity:** **HIGH**
- **Exact Files & Locations:** `apps/web/src/server/commerce/crypto.ts:24-32`, `apps/web/src/server/ai/aiKey.ts:23-36`, `apps/web/src/lib/env.ts:3-116`.
- **Evidence & Root Cause:** `crypto.ts:28` retains hardcoded `"amburax-pos-commerce-secret-key-32b"` and `DATABASE_URL` in `readKeys()`; `aiKey.ts:24-27` retains `DATABASE_URL` in `legacyKey()`; `env.ts` does not validate `AI_KEY_ENCRYPTION_KEY` (`PHASE-C.4-SECURITY-PRIVACY-REVIEW.md` §3.1).
- **Recommended Fix:** Remove both legacy decryption fallbacks from `crypto.ts` and `aiKey.ts`; enforce `AI_KEY_ENCRYPTION_KEY` (>= 32 chars) in `env.ts` when `NODE_ENV === "production"`.
- **Files Expected to Change:** `apps/web/src/server/commerce/crypto.ts`, `apps/web/src/server/ai/aiKey.ts`, `apps/web/src/lib/env.ts`, crypto unit tests.
- **Regression Tests:** Unit tests verifying legacy hardcoded key & `DATABASE_URL` ciphertexts fail decryption and production env parsing fails closed when `AI_KEY_ENCRYPTION_KEY` is absent or `< 32` chars.
- **Risk & Dependencies:** Low risk (0 production secrets stored yet; test/dev `.env` must define a 32-char test key).
- **Estimated Engineering Effort:** **2–3 hours** (implementation 1h, test env audit & unit tests 1.5h).
- **Required Approval:** **Project Owner Approval (Security Blocker)**.
- **Closure Criteria:** Zero hardcoded secrets in repo; SAST/grep clean for `amburax-pos-commerce-secret-key`; all crypto & env tests pass.

---

#### Package 2.3 — `AMB-SEC-02` & `AMB-SEC-03` (Server-Side Phone Masking, Audited Unmask, & Receipt Masking)
- **Finding ID:** `AMB-SEC-02`, `AMB-SEC-03`
- **Severity:** **HIGH**
- **Exact Files & Locations:** `apps/web/src/app/(app)/customers/CustomerPhoneCell.tsx:22-45`, `customers/page.tsx:298`, `CustomerDetailPanel.tsx:190`, `api/v1/customers/route.ts`, `PosTerminal.tsx:3192,3440`, `sales/[id]/page.tsx:231,285`, `sales/imported/page.tsx:108`, `apps/web/src/client/hardware/escpos.ts:256`, `TaxInvoiceA4View.tsx:172-173`, `ThermalPrinterModal.tsx:271`.
- **Evidence & Root Cause:** Server transmits raw 10-digit customer phone numbers to all browser roles; `CustomerPhoneCell` lets any user unmask locally with zero RBAC/audit; ESC/POS thermal receipts and A4 invoices print full unmasked phones (`PHASE-C.4-SECURITY-PRIVACY-REVIEW.md` §3.2–3.3).
- **Recommended Fix:** Apply server-side `maskPhone()` (`******1234`) across API/SSR payloads and receipt/invoice formatters; replace client toggle with role-gated `POST /api/v1/customers/[id]/reveal-phone` (`OWNER`/`STORE_MANAGER` only) recording `writeAuditLog`.
- **Files Expected to Change:** New `apps/web/src/lib/piiMask.ts`, `customers.ts`, `CustomerPhoneCell.tsx`, `customers/page.tsx`, `CustomerDetailPanel.tsx`, new `api/v1/customers/[id]/reveal-phone/route.ts`, `escpos.ts`, `TaxInvoiceA4View.tsx`, `ThermalPrinterModal.tsx`, `escposHardware.test.ts`, `receiptFormats.test.ts`.
- **Regression Tests:** API/integration RBAC + audit log tests for phone reveal; unit tests verifying ESC/POS buffer & A4 HTML contain `******3210` and never raw `"9876543210"`; Playwright customer screen check.
- **Risk & Dependencies:** Medium UI touch surface; must preserve WhatsApp receipt workflow ergonomics (e.g., server-resolved send or explicit opt-in) and B2B GST invoice rules (CA check `TSK-018`).
- **Estimated Engineering Effort:** **6–8 hours** (masking + reveal API 3.5h, receipt/invoice updates 1.5h, tests 2.5h).
- **Required Approval:** **Project Owner Approval (Security Blocker)**.
- **Closure Criteria:** Zero unmasked customer phone numbers in cashier API/RSC payloads or retail receipt outputs; privileged unmask writes verified `audit_logs` rows.

---

### TIER 3 — INVENTORY, RETURNS, EXCHANGES & KHATA INTEGRITY

#### Package 3.1 — `INT-POLICY-01` (Company / Khata Checkout Policy Alignment)
- **Finding ID:** `INT-POLICY-01`
- **Severity:** **HIGH** (Product Policy Decision)
- **Exact Files & Locations:** `apps/web/src/server/sales/saleService.ts:275-292, 510-515`, `apps/web/src/test-integration/customerUdhar.test.ts:131, 274`.
- **Evidence & Root Cause:** Commit `59c48fb9` auto-creates/links a default `Company` inside `createSale()` for any `companyId: null` store, contradicting the comment at `saleService.ts:275-276` and making `saleService.ts:510-515` (`"isn't linked to a company"`) dead code. Causes 2 failures in `customerUdhar.test.ts`.
- **Recommended Fix:** Pending Owner choice among the 3 options in `PHASE-C.4-OWNER-DECISION-PACKET.md` Workstream C. **Recommended Option 2:** Permit ordinary cash/UPI/card sales on unmapped stores without auto-creating a `Company` during checkout, while strictly requiring an explicit linked `Company` before Khata/Udhar is permitted (removing lines `278-292` from `saleService.ts` while keeping `ensureTenantCompany()` in onboarding/Khata setup).
- **Files Expected to Change:** Option 2: `apps/web/src/server/sales/saleService.ts` (remove lines 278–292). Option 3 (if chosen instead): `saleService.ts` (update comment & remove dead branch 510–515) + `customerUdhar.test.ts:131,274`.
- **Regression Tests:** `customerUdhar.test.ts` (100% pass under chosen policy), `sales.test.ts`, onboarding store-setup tests.
- **Risk & Dependencies:** Depends on Owner Product Policy decision AND `CONC-COMP-01`.
- **Estimated Engineering Effort:** **1.5–2.5 hours** (code/test alignment 1h, PG16 verification 1h).
- **Required Approval:** **Project Owner Product Policy Decision** — independent approval.
- **Closure Criteria:** Single unambiguous policy documented and enforced in code + `customerUdhar.test.ts` lines 131 & 274 passing cleanly.

---

#### Package 3.2 — `INV-RACE-01` (Flipkart Webhook Inventory Single-Writer Alignment)
- **Finding ID:** `INV-RACE-01`
- **Severity:** **HIGH**
- **Exact Files & Locations:** `apps/web/src/app/api/v1/commerce/flipkart/webhook/route.ts`, `apps/web/src/server/inventory/stockLedger.ts`.
- **Evidence & Root Cause:** Flipkart webhook handler mutates `stock_levels.quantity` via raw subtraction without writing `stock_movements` ledger rows or using deterministic idempotency keys, causing ledger drift and double-deduction on webhook retries.
- **Recommended Fix:** Route all Flipkart order stock deductions/cancellations inside `db.$transaction` through `applyStockMovement()` with deterministic `idempotencyKey: FLIPKART:${orderId}:${sku}` and `variantId ASC` sorting.
- **Files Expected to Change:** `apps/web/src/app/api/v1/commerce/flipkart/webhook/route.ts` (and related commerce handler), new integration test `flipkartStockLedger.test.ts`.
- **Regression Tests:** PG16 test: concurrent Flipkart webhook + `createSale()` + duplicate webhook replay -> verify `stock_levels.quantity === SUM(stock_movements.quantityDelta)` and zero double-deduction.
- **Risk & Dependencies:** Low-Medium; must preserve Flipkart webhook response timing (< 2s).
- **Estimated Engineering Effort:** **3–4 hours**.
- **Required Approval:** **Project Owner Approval (Business Logic)**.
- **Closure Criteria:** Zero direct mutations of `stock_levels` outside `stockLedger.ts`/CAP-01; webhook replay idempotency proven on PG16.

---

#### Package 3.3 — `FIN-KHATA-DRIFT-01` & `FIN-RET-KEY-01` (Khata Ledger Read Alignment & Return Movement Determinism)
- **Finding ID:** `FIN-KHATA-DRIFT-01`, `FIN-RET-KEY-01`, `FIN-RET-LOCK-01`
- **Severity:** **MEDIUM** (`FIN-KHATA-DRIFT-01`, `FIN-RET-KEY-01`), **LOW** (`FIN-RET-LOCK-01`)
- **Exact Files & Locations:** `apps/web/src/server/sales/customers.ts:34-102`, `apps/web/src/server/sales/returnService.ts:150-250`.
- **Evidence & Root Cause:** `getCustomerDue()` calculates balances from `sales - khata_payments` rather than authoritative `khata_receivable_entries`; `returnService.ts:212-214` writes `referenceId: sale.id` and `idempotencyKey: randomUUID()` in unsorted item order.
- **Recommended Fix:** Align customer due queries with authoritative `khata_receivable_entries` (net of `CREDIT_REVERSAL` and payments); sort return lines by `variantId ASC`, create `SaleReturn` (or pre-allocate `saleReturnId`) first, and write deterministic `SALE_RETURN:${returnId}:${originalItem.id}` movement keys with `referenceId: returnId`.
- **Files Expected to Change:** `apps/web/src/server/sales/customers.ts`, `apps/web/src/server/sales/returnService.ts`, integration tests.
- **Regression Tests:** PG16 tests verifying due balance parity after void/reversal/partial return, multi-variant reverse-order return concurrent with `createSale()`, and deterministic movement keys.
- **Risk & Dependencies:** Depends on `INT-POLICY-01` & `SEC-PRIV-01`.
- **Estimated Engineering Effort:** **4–5 hours**.
- **Required Approval:** **Project Owner Approval (Business Logic)**.
- **Closure Criteria:** 100% parity between `khata_receivable_entries` and customer due display; zero random movement keys in `returnService.ts`.

---

### TIER 4 — GENUINE USER-FACING UI & E2E DEFECTS

#### Package 4.1 — `UI-ZOOM-01` (Remove Global `html { zoom: 0.97 }` Defect)
- **Finding ID:** `UI-ZOOM-01` (subset of `E2E-UI-DRIFT-01`: **9 E2E failures**)
- **Severity:** **HIGH**
- **Exact Files & Locations:** `apps/web/src/app/globals.css:5-9`; affected specs: `e2e/login.spec.ts` (6 viewports), `e2e/ux.spec.ts:33`, `e2e/payment-click-repro.spec.ts:76` (2 viewports).
- **Evidence & Root Cause:** Commit `f26e57f5` (`2026-11-14`) applied global `html { zoom: 0.97; }` and Firefox `-moz-transform: scale(0.97)`, shrinking every `44px` (`h-11`) WCAG/Apple HIG touch target to `42.671875px` (`< 44px` failure) and distorting `getBoundingClientRect()` vs `scrollHeight` by ~3% (`PHASE-C.4-E2E-FAILURE-ANALYSIS.md` §3.1).
- **Recommended Fix:** Remove global `zoom: 0.97` and `@supports (-moz-appearance: none)` scale transform from `apps/web/src/app/globals.css:5-9`. Address any `/pos` density needs exclusively via scoped responsive Tailwind classes inside `/pos` while preserving `>= 44px` touch targets and keyboard accessibility.
- **Files Expected to Change:** `apps/web/src/app/globals.css` (plus optional scoped `/pos` spacing if visual audit shows overflow).
- **Regression Tests:** Re-run `e2e/login.spec.ts` (all 6 viewports), `e2e/ux.spec.ts`, `e2e/payment-click-repro.spec.ts` **without weakening any 44px or viewport assertion**.
- **Risk & Dependencies:** Low risk; immediate cross-browser geometry & accessibility improvement. Visual spot-check on 1280×720 and 1366×768 `/pos` required.
- **Estimated Engineering Effort:** **2–3 hours** (CSS removal + visual check across 6 viewports + E2E verification).
- **Required Approval:** **Project Owner Approval (UI Defect Fix)**.
- **Closure Criteria:** All 9 zoom-related E2E assertions pass unchanged across desktop, tablet, and mobile viewports.

---

#### Package 4.2 — `UI-FORM-01` (Restore Login Input `name` Attributes & Align `/dashboard` Route Expectations)
- **Finding ID:** `UI-FORM-01` + `E2E-ROUTE-01` (subset of `E2E-UI-DRIFT-01`: **13 E2E failures**)
- **Severity:** **MEDIUM**
- **Exact Files & Locations:** `apps/web/src/app/login/LoginForm.tsx:214, 237` (actual HTML defect — omits `name="email"` and `name="password"` despite line 252 comment); stale `/home` specs: `e2e/customers.spec.ts`, `e2e/inventory-adjustments.spec.ts`, `e2e/inventory-receipts.spec.ts`, `e2e/inventory.spec.ts`, `e2e/catalog.spec.ts:10`, `e2e/dashboard.spec.ts:10`.
- **Evidence & Root Cause:** Missing `name` attributes break password managers, HTML form semantics, and `page.fill('input[name="email"]')` (11 60-second timeouts). Separately, `/dashboard` is verified as the intended post-login route (`apps/web/src/app/(app)/home` does not exist), while 6 specs still assert legacy `/home` (`PHASE-C.4-E2E-FAILURE-ANALYSIS.md` §3.2–3.3).
- **Recommended Fix:** Add `name="email"` (line 214) and `name="password"` (line 237) to `LoginForm.tsx`; update the 6 legacy E2E specs from `/home` to `/dashboard` (do **not** alter the `/dashboard` application route).
- **Files Expected to Change:** `apps/web/src/app/login/LoginForm.tsx`, 6 E2E spec files.
- **Regression Tests:** Re-run all 6 affected Playwright specs on Chromium against local PG16.
- **Risk & Dependencies:** Very low risk; improves browser autofill & accessibility.
- **Estimated Engineering Effort:** **2 hours**.
- **Required Approval:** **Project Owner Approval (`E2E-UI-DRIFT-01` Scope)**.
- **Closure Criteria:** All 13 affected tests pass with zero 60s locator timeouts and verified `/dashboard` navigation.

---

#### Package 4.3 — `E2E-HELPER-01`, `E2E-DETAILS-01`, `E2E-COPY-01`, `E2E-FIXTURE-01` (Remaining 11 E2E Test-Only Alignments)
- **Finding ID:** `E2E-HELPER-01` (5), `E2E-DETAILS-01` (2), `E2E-COPY-01` (3), `E2E-FIXTURE-01` (1)
- **Severity:** **LOW** (Test harness & fixture drift)
- **Exact Files & Locations:** `apps/web/e2e/terminal.ts:88-89`, `apps/web/e2e/till-interaction.spec.ts:129`, `apps/web/e2e/till-journey.spec.ts:191`, `apps/web/e2e/catalog-redesign.spec.ts:35`, `apps/web/e2e/create-new-shop.spec.ts:106`, `apps/web/e2e/full-shop-operations.spec.ts:78`, `apps/web/e2e/customerProfile.spec.ts:35`.
- **Evidence & Root Cause:** `PHASE-C.4-E2E-FAILURE-ANALYSIS.md` §3.4–3.7 verified:
  - `terminal.ts` clicks a terminal picker button that detaches when `/till` auto-resumes an open shift (5 failures).
  - `SessionPanel.tsx:290-306` intentionally tucked `Quick close without counting` inside `<details>` as a financial control guardrail so cashiers count cash before closing (2 failures — **do NOT weaken this financial control!**).
  - Breadcrumb `"Dashboard / Products"` and F6 modal `"Offers & Counter Schemes"` reflect intentional copy updates (3 failures).
  - `customerProfile.spec.ts:35` calls `db.tenant.create()` without required `id` (1 failure).
- **Recommended Fix:** Update `e2e/terminal.ts` to handle auto-resumed shift state cleanly; expand `<summary>Quick close without counting</summary>` before clicking `Close shift` in the 2 till specs (preserving the financial safeguard); align the 3 copy assertions; pass explicit `id: randomUUID()` in `customerProfile.spec.ts:35`.
- **Files Expected to Change:** 7 files strictly inside `apps/web/e2e/` (zero application files).
- **Regression Tests:** Full 23-spec Playwright suite run on Chromium against isolated PG16 port `5434`.
- **Risk & Dependencies:** Zero production code risk; depends on Packages 4.1 & 4.2 for clean full-suite run.
- **Estimated Engineering Effort:** **3–4 hours** (edits 1.5h, full 23-spec Chromium verification ~1h + triage).
- **Required Approval:** **Project Owner Scope Approval (`E2E-UI-DRIFT-01`)**.
- **Closure Criteria:** 78/78 non-opt-in E2E tests pass (3 opt-in `audit-real-shop.spec.ts` skipped by design), 0 HTTP 500/503s, zero weakened assertions.

---

### TIER 5 — INTEGRATION FIXTURE & TEST RELIABILITY

#### Package 5.1 — `INT-DRIFT-01` (3 Verified Test-Only Integration Fixture & Clock Fixes)
- **Finding ID:** `INT-DRIFT-01`
- **Severity:** **MEDIUM** (Test suite reliability)
- **Exact Files & Locations:**
  - `apps/web/src/test-integration/erpKhata.test.ts:107` (Clock/Time Drift: hardcoded `due_date: "2026-10-25"`).
  - `apps/web/src/test-integration/erpCatalog.test.ts:61` (Invalid Fixture: non-GST tenant `taxId: null` after commit `098aa123` allowed `UNSPECIFIED` on non-GST shops).
  - `apps/web/src/test-integration/gstSetup.test.ts:10, 48` (Invalid Fixture: Gujarat GSTIN `24...` against Maharashtra `Store A` after commit `a1653e6f` enforced same-state rule).
- **Evidence & Root Cause:** Verified via commit provenance in `PHASE-C.4-INTEGRATION-FAILURE-ANALYSIS.md` §2.3–2.5. None of these 3 represent application defects.
- **Recommended Fix:**
  1. `erpKhata.test.ts`: compute `due_date` dynamically relative to `Date.now()` (`-10 days` for overdue, `+30 days` for future).
  2. `erpCatalog.test.ts`: seed `taxId: "27ABCDE1234F1Z5"` (GST-registered tenant) in Test 1, and add a sibling test asserting non-GST shops permit `UNSPECIFIED`.
  3. `gstSetup.test.ts`: use Maharashtra GSTIN (`27...`) in the happy-path test and add a negative test asserting cross-state GSTIN (`24...`) is rejected.
- **Files Expected to Change:** `erpKhata.test.ts`, `erpCatalog.test.ts`, `gstSetup.test.ts` (test-only).
- **Regression Tests:** Full 70-file PostgreSQL 16 integration suite on `127.0.0.1:5434` (`amburax_test`).
- **Risk & Dependencies:** Zero application risk. Combined with Packages 1.2 (`CONC-COMP-01`), 2.1 (`SEC-PRIV-01`), and 3.1 (`INT-POLICY-01`), closes **all 10/10** historical integration failures.
- **Estimated Engineering Effort:** **2 hours** (fixture edits 0.75h, targeted + full PG16 verification 1.25h).
- **Required Approval:** **Scope Approval (Test-Only Fixture Corrections)**.
- **Closure Criteria:** 70/70 integration test files and 100% of integration tests passing on isolated PG16 with zero date fragility.

---

### TIER 6 — PERFORMANCE OPTIMIZATION

#### Package 6.1 — `PERF-GAP-01` & `RISK-PERF-03` (Checkout Latency `< 350 ms` p95 & Pool Singleton Fix)
- **Finding ID:** `PERF-GAP-01`, `RISK-PERF-03`
- **Severity:** **HIGH** (`PERF-GAP-01`), **CRITICAL** (`RISK-PERF-03`)
- **Exact Files & Locations:** `apps/web/src/server/sales/saleService.ts:262-386, 687-752`, `apps/web/src/server/db.ts:10-30`, `apps/web/prisma/schema.prisma` (optional index pass).
- **Evidence & Root Cause:** Modeled remote tx duration is `389 ms` at 35 ms RTT (`+39 ms` above immutable `NFR-PERF-01: p95 < 350 ms` before pre-tx & HTTP overhead); `saleService.ts:729-752` still executes $O(U)$ sequential variant upserts; `db.ts:28` omits production singleton caching (`PHASE-C.4-PERFORMANCE-REMEDIATION-PLAN.md`).
- **Recommended Fix:**
  1. Fix `db.ts:28` to cache `globalThis.__prisma = db` in production and enforce explicit pool sizing parameters.
  2. Replace $O(U)$ `stock_levels` upsert loop (`saleService.ts:729-752`) with single-statement `UNNEST` returning `quantity` and `avgCostMinor` (eliminating `stockLevel.findMany` at line 687) while preserving `variantId ASC` lock ordering and leaving `Store.nextBillSeq` (`CAP-02`) untouched.
  3. Parallelize pre-tx context/auth reads (`saleService.ts:262-307`).
  4. Require co-located compute + PostgreSQL (`RTT <= 2 ms`) and execute Scenarios S1–S4 (`next build && next start`) reporting empirical **p50, p95, p99**.
- **Files Expected to Change:** `apps/web/src/server/db.ts`, `apps/web/src/server/sales/saleService.ts`, new benchmark script & concurrency verification tests.
- **Regression Tests:** `cap01Scenarios.test.ts`, `costPinSupplierReturn.test.ts`, full PG16 integration suite, and Scenarios S1–S4 concurrent load benchmark.
- **Risk & Dependencies:** Medium risk (modifies checkout hot path). Depends on `CAP01-CHK-01` ratification and `CONC-COMP-01` closure. Must NOT modify `Store.nextBillSeq` (CAP-02).
- **Estimated Engineering Effort:** **8–12 hours** (`db.ts` + `UNNEST` + pre-tx merge 5h, `EXPLAIN ANALYZE` + regression testing 3h, S1–S4 production-build load benchmark 3–4h).
- **Required Approval:** **Separate Project Owner Implementation Approval**.
- **Closure Criteria:** Empirical production-build S1–S4 benchmark achieves end-to-end **`p95 < 350 ms`** (with p50/p95/p99 published), 0 deadlocks, 0 pool starvation errors.

---

### TIER 7 — OUTBOX OPERATIONAL READINESS

#### Package 7.1 — `OUTBOX-OPS-01` (Production Operationalization of Standalone Outbox Worker)
- **Finding ID:** `OUTBOX-OPS-01`
- **Severity:** **HIGH** (Operational Production Blocker)
- **Exact Files & Locations:** `apps/web/src/server/events/outboxWorker.ts`, `apps/web/src/server/events/outboxRunner.ts`, `apps/web/src/server/events/outboxDispatcher.ts:170, 188, 314-333`, `qa-assessment/OUTBOX-THROUGHPUT-BENCHMARK.md`.
- **Evidence & Root Cause:** Workstream I review (`PHASE-C.4-OWNER-DECISION-PACKET.md` §10) confirms core runner mechanics work in unit tests, but reveals production-readiness gaps:
  1. `OUTBOX-THROUGHPUT-BENCHMARK.md` cites parameters (`MAX_ATTEMPTS = 5`, jitter, `batchSize = 50`, `status = 'PENDING'`) that do **not** match `outboxDispatcher.ts` (`MAX_ATTEMPTS = 8`, no jitter, `batchSize = 20`, hardcoded `tenant_seq <= 20`, `publishedAt`/`deadLetteredAt`).
  2. No worker HTTP `/healthz` or `/metrics` probe, no dead-letter alerting webhook/alarm, no jitter on retry backoff (thundering-herd risk after ERPNext outage), and no live PG16 multi-worker + DB-outage + restart soak test.
  3. No production container/process supervisor specification (ECS task definition / Dockerfile entrypoint / systemd unit — deployment provisioning remains blocked).
- **Recommended Fix:** Reconcile benchmark documentation with actual code; add bounded jitter to retry backoff; add dead-letter / queue-age operational alert hooks and optional liveness probe; execute live PG16 multi-worker crash-recovery & DB-disconnect soak test; prepare IaC/container manifest (without deploying to AWS).
- **Files Expected to Change:** `outboxDispatcher.ts`, `outboxWorker.ts`, `outboxRunner.ts`, `qa-assessment/OUTBOX-THROUGHPUT-BENCHMARK.md`, new PG16 multi-worker soak test `outboxMultiWorkerSoak.test.ts`.
- **Regression Tests:** Live PG16 multi-worker test (2 workers × 500 events, kill -9 mid-lease, DB reconnect recovery, poison message dead-letter isolation -> 0 lost events, 0 duplicates).
- **Risk & Dependencies:** Low-Medium; does not alter checkout transaction. AWS provisioning stays blocked under `BLK-PROD-01`.
- **Estimated Engineering Effort:** **6–8 hours**.
- **Required Approval:** **Project Owner Approval (Operational Readiness Scope)**.
- **Closure Criteria:** Live PG16 soak test passes with 0 lost/duplicate events; dead-letter alerting & health probe verified; documentation matches code 100%.

---

### TIER 8 — REMAINING PRODUCTION-READINESS REQUIREMENTS

| Finding ID | Severity | Exact Locations | Root Cause / Gap | Recommended Fix | Regression / Verification | Dependencies | Estimated Effort | Required Approval | Closure Criteria |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| **`BLK-UI-01`** (Offline POS Checkout) | **CRITICAL** | `apps/web/src/app/(app)/pos/PosTerminal.tsx`, `offlineDb.ts` | UI pulses "Offline Mode" but submits raw `fetch('/api/v1/sales')` instead of queueing to IndexedDB. | Wire `PosTerminal.tsx` to `offlineDb.ts` queue with idempotent replay, stock/price conflict UI, and shift reconciliation. | Playwright offline network-intercept E2E test + replay idempotency test. | Tiers 1 & 4 | **16–24 hours** | Owner Approval | Offline checkout queues locally, survives reload, and reconciles cleanly with 0 duplicate bills on reconnect. |
| **`BLK-UI-02`** (Scanner & F-Key Workflow) | **HIGH** | `apps/web/src/app/(app)/pos/PosTerminal.tsx`, `/till` | Hardware wedge barcode scanner & F-key listeners exist in `/till` but are missing/incomplete in `/pos`. | Port keyboard-wedge interceptor & full F-key bindings to `/pos` (or unify terminal routes). | Playwright synthetic rapid-keystroke scanner & F-key E2E suite. | Tier 4 | **8–12 hours** | Owner Approval | Barcode scan adds SKU in `< 100 ms` without mouse; all documented F-keys verified in E2E. |
| **`BLK-002` / `CAP-02`** (Bill Sequence Scale) | **HIGH** | `saleService.ts:629-634`, `billNumber.ts` | `Store.nextBillSeq` serializes all tills in one store on a single row lock. | Implement Owner + CA approved sequence model (e.g., till-partitioned `STORE-TILL-SEQ` or Postgres `SEQUENCE`). | Multi-till 10+ concurrent lane stress test + statutory uniqueness audit. | **Owner DEC-02 + CA GST Sign-off (`TSK-018`)** | **12–16 hours** | **Owner + External CA** | Zero `Store` row write-lock during checkout; CA written sign-off on CGST Rule 46(b) compliance. |
| **`BLK-GST-01` / `TSK-018`** (CA GST Certification) | **CRITICAL** | `saleTotals.ts`, `gstSetup.ts`, `TaxInvoiceA4View.tsx` | Software tests cannot legally certify Indian GST MRP backward tax, apparel ₹1,000/₹2,500 slab rules, credit notes, or Rule 46(b). | Engage qualified Indian Chartered Accountant with tax calculation memo, sample invoices, and credit-note trails. | Formal signed CA compliance certificate / opinion memo. | Package 1.3 (exchange credit notes) | **External (CA)** | **Owner + External CA** | Signed CA certification filed in `qa-assessment/`; any statutory findings remediated and re-verified. |
| **`BLK-DR-01`** (DR & Backup Verification) | **HIGH** | Infrastructure / DB Runbooks | Zero verified RDS automated backup, PITR restore drill, RPO/RTO validation, or DB role least-privilege (`REVOKE UPDATE/DELETE` on `audit_logs`, `khata_receivable_entries`). | Execute staging backup + PITR restore drill; apply DB role least-privilege separation (app role vs migration role). | Timed restore drill log + DB role permission test (`UPDATE audit_logs` rejected). | Tier 6 & Tier 7 | **8–12 hours** | Owner Approval (Staging Infra) | Documented RPO/RTO met in staging restore drill; append-only tables enforced at PostgreSQL role level. |
| **`BLK-PROD-01` / `TSK-015`** (Production Release Gate) | **CRITICAL** | All systems | Production release strictly blocked until Tiers 1–8 close with verified staging evidence. | Final Release Readiness Review (Phase D) presenting 100% green unit/integration/E2E/perf/security/CA evidence. | Complete Phase D Qualification Sign-off Package. | **ALL Tiers 1–8** | **4–6 hours** | **Project Owner Final Release Sign-off** | 0 open Critical/High blockers; formal written Owner Go-Live Authorization. |

---

## 3. Summary Effort Rollup (Pre-Production Engineering Estimate)

| Priority Tier | Packages | Estimated Engineering Effort | Approval Gate |
| :--- | :--- | :---: | :--- |
| **Tier 1:** Financial & Concurrency | `CAP01-CHK-01`, `CONC-COMP-01`, `FIN-EXCH-01/02`, `FIN-RET/VOID-CONC-01` | **13.25 – 17.25 hrs** | Individual Owner Approvals (4 items) |
| **Tier 2:** Security & Privacy | `SEC-PRIV-01`, `SEC-ENV-01`, `AMB-SEC-02`, `AMB-SEC-03` | **12.0 – 16.0 hrs** | Individual Owner Approvals |
| **Tier 3:** Inventory & Khata Integrity | `INT-POLICY-01`, `INV-RACE-01`, `FIN-KHATA-DRIFT-01`, `FIN-RET-KEY-01` | **8.5 – 11.5 hrs** | Owner Policy + Business Logic Approval |
| **Tier 4:** UI & E2E Remediation | `UI-ZOOM-01`, `UI-FORM-01`, `E2E-HELPER/DETAILS/COPY/FIXTURE` | **7.0 – 9.0 hrs** | Owner UI & Test Scope Approval |
| **Tier 5:** Integration Fixture Fixes | `INT-DRIFT-01` | **2.0 hrs** | Scope Approval |
| **Tier 6:** Performance Optimization | `PERF-GAP-01`, `RISK-PERF-03` | **8.0 – 12.0 hrs** | Separate Implementation Approval |
| **Tier 7:** Outbox Ops Readiness | `OUTBOX-OPS-01` | **6.0 – 8.0 hrs** | Owner Operational Scope Approval |
| **Tier 8:** Production Blockers (excl. external CA) | `BLK-UI-01`, `BLK-UI-02`, `CAP-02`, `BLK-DR-01`, `BLK-PROD-01` | **48.0 – 70.0 hrs** | Owner + External CA + Final Release Gate |
| **Immediate Phase C.5 Stabilization Subtotal (Tiers 1–5)** | **Closes all 43 Phase C.3 test failures + critical financial/security defects** | **42.75 – 55.75 hrs** | Staged Owner Approvals |

---

**Certified by:**  
AGENT 00 — Master Engineering Orchestrator  
*(Remediation Priority Plan — Strictly Read-Only; Zero Implementation Executed)*
