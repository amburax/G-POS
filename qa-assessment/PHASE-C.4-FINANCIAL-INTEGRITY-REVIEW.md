# AMBURAX G-POS — PHASE C.4 FINANCIAL INTEGRITY REVIEW (WORKSTREAM H)

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Retail & Garment Point of Sale) |
| **Document ID** | `AMB-PHASE-C4-FIN-INTEGRITY` |
| **Authority** | Project Owner |
| **Master Orchestrator** | AGENT 00 — Master Engineering Orchestrator |
| **Independent Reviewer** | ChatGPT |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Branch / Baseline HEAD** | `feature/garment-product-flow` @ `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Date** | 2026-11-18 |
| **Audit Mode** | Strictly Read-Only Independent Financial & Transactional Integrity Review |
| **GST / Statutory Posture** | **NO GST STATUTORY CALCULATION OR BUSINESS-RULE CHANGES MADE** (CA Review `TSK-018` remains `BLOCKED_CA`) |

---

## 1. Executive Summary

AGENT 00 conducted an independent, line-by-line forensic code audit across all nine financial workflows in AMBURAX G-POS, testing prior Phase C verification claims directly against live source code and PostgreSQL 16 execution evidence (`898/908` integration tests; `1,416/1,416` unit tests).

### Critical Independent Audit Findings

1. **`FIN-EXCH-01` (CRITICAL — Residual Defect Previously Marked Resolved under `FIN-DISTORT-01`):**
   - `apps/web/src/server/sales/exchangeService.ts:166-187` creates a `SaleReturn` with **no `SaleReturnPayment` rows**, then invokes `createSale()` passing `payment: { method: input.settlement.method }` with **no net-settlement override**.
   - As a result, `createSale()` records a `CONFIRMED` `SalePayment` for the **entire `newSale.totalMinor`** rather than `netDifferenceMinor = newSaleTotalMinor - totalReturnCreditMinor`.
   - In `apps/web/src/server/pos/cashRegister.ts:42-66` (`expectedDrawerCash`), `takings()` sums full `sale_payments.amountMinor` while `sessionCashRefunds()` sums `sale_return_payments.amountMinor` (`0`). Every exchange overstates expected till cash by `totalReturnCreditMinor` (and reverses sign when the store owes a refund difference).
   - **Discount Over-Credit (`FIN-EXCH-02`, HIGH):** `exchangeService.ts:112,136` computes `Math.round(saleItem.lineTotalMinor * (item.quantity / saleItem.quantity))`, ignoring `saleItem.lineDiscountMinor`. Because `saleTotals.ts:154-156` stores gross pre-bill-discount `lineTotalMinor` (`netMinor = lineTotalMinor - lineDiscountMinor`), exchanging any item from a bill with a bill-level discount over-credits the customer by the discount amount (unlike `returnService.ts:174`, which subtracts `originalItem.lineDiscountMinor`).
2. **`CONC-COMP-01` (CRITICAL — Unresolved Checkout Race):**
   - `ensureTenantCompany()` (`apps/web/src/server/tenant/tenantCompany.ts:26-89`) causes `P2002` + cascade `40P01` deadlock on concurrent first-ever `createSale()` calls (`sales.test.ts` 4b/4c, `posSession.test.ts:694,716`) and risks `25P02` interactive-transaction abort in `storeSetup.ts:116`.
3. **`FIN-RET-CONC-01` (HIGH — Non-Serializable Return & Exchange Over-Return Window):**
   - `returnService.ts:146-170` comments *"Lock the original sale item conceptually by aggregating current state inside Serializable tx"*, but `db.$transaction()` runs at PostgreSQL default `READ COMMITTED` without locking the `sales` parent row (`SELECT ... FOR UPDATE`).
   - `exchangeService.ts:71-118` reads `originalSale.returns` **outside** `db.$transaction` with zero row lock. Two concurrent returns or a concurrent return + exchange with distinct idempotency keys can both pass the quantity check and over-refund/over-credit the same `SaleItem`.
4. **`FIN-VOID-CONC-01` (MEDIUM — Pre-Transaction State Validation on Sale Cancellation):**
   - `saleCancelService.ts:44-116` checks `sale.status` and `sale.returns.length` outside `db.$transaction`, then updates `sales` by `id` only (`WHERE id = sale.id`) without `SELECT ... FOR UPDATE` or `WHERE status = 'COMPLETED'`. Although `SALE_VOID:${sale.id}:${item.id}` prevents duplicate `stock_movements` via unique constraint `P2002`, a concurrent `cancelSale` + `createReturn` race can both pass pre-tx guards and commit both a `VOIDED` sale and a `SaleReturn` (double inventory restoration + double refund/reversal).
5. **`FIN-KHATA-DRIFT-01` (MEDIUM — Dual Source of Truth for Customer Due Calculation):**
   - `customers.ts:34-102` (`getCustomerDue`, `getCustomersDueBatch`) computes due balance from `SUM(sales.totalMinor - sales.paidMinor) - SUM(khata_payments.amountMinor)`, bypassing the authoritative `khata_receivable_entries` ledger (where `CREDIT_REVERSAL` and return-credit entries live). While `saleCancelService.ts` sets `sale.status = 'VOIDED'` (which `sales` excludes), non-void ledger reversals/credit notes in `khata_receivable_entries` will diverge from `getCustomerDue()`.
6. **Verified Strengths (Confirmed Holding in Live PG16):**
   - `CAP01-CHK-01` (`saleService.ts:810` `unitCostMinor: null` on outbound `SALE` movements + `saleItem.unitCostMinor` pinning at `saleService.ts:710`) passes `costPinSupplierReturn.test.ts` 11/11 against real PG16 `stock_movements_unit_cost_check`.
   - `saleService.ts` CAP-01 lock hierarchy (`Customer -> Store -> StockLevel ASC -> Reservation -> PendingPriceChange -> Idempotency`) and transactional `writeAuditLogTx` across sales, returns, cancellations, and exchanges are intact.
   - `saleCancelService.ts:142-173` atomically writes immutable `CREDIT_REVERSAL` entries with full 6-tuple scope pointers and deterministic `VOID_REVERSAL:${entry.id}` idempotency keys.

---

## 2. Workflow-by-Workflow Independent Review

### 2.1 Sale Creation & Cancellation (`saleService.ts`, `saleCancelService.ts`)
- **Sale Creation (`apps/web/src/server/sales/saleService.ts`):**
  - Pre-tx validation resolves capability (`RETAIL`), store scope (`ensureTenantCompany` at lines 278–292 — subject to `CONC-COMP-01` and `INT-POLICY-01`), cashier RBAC, POS shift, variant pricing, bill discount + PIN authorization, and tender sum checks.
  - Inside `inTransaction` (lines 589–920): locks `Customer` (`FOR UPDATE`, line 593), locks `Store` and increments `nextBillSeq` (lines 629–634), creates `Sale` + `SalePayment` rows (lines 636–668), pins weighted average cost onto `sale_items.unitCostMinor` (lines 687–713), upserts `stock_levels` in deterministic `variantId ASC` order (lines 718–752), checks active reservations in batch (lines 757–782), bulk-inserts `stock_movements` with `unitCostMinor: null` (lines 796–818), runs FIFO `consumeOlderStock` (lines 821–845), posts Khata receivable via `postOnAccountCreditSale` (lines 849–859), enqueues `SaleCompleted` outbox event, and writes transactional audit log via `writeAuditLogTx`.
  - **Idempotency:** Enforced by `@@unique([tenantId, idempotencyKey])` on `sales` (`schema.prisma`), with pre-tx lookup and `P2002` catch replay.
  - **Defects:** `CONC-COMP-01` (pre-tx `ensureTenantCompany` race) and `INT-POLICY-01` (auto-linking `companyId: null` stores).
- **Sale Cancellation (`apps/web/src/server/sales/saleCancelService.ts`):**
  - Checks same-day IST (`erpDate`), Manager/Owner role or `verifyApprovalPin`, and `sale.returns.length === 0` **before** opening `db.$transaction` (lines 44–106).
  - Inside `db.$transaction` (lines 109–205): sets `sale.status = VOIDED`, marks `sale_payments.status = FAILED`, restores inventory via `applyStockMovement` with deterministic `idempotencyKey: SALE_VOID:${sale.id}:${item.id}`, creates `CREDIT_REVERSAL` entries in `khata_receivable_entries` with `idempotencyKey: VOID_REVERSAL:${entry.id}`, enqueues `SaleVoided` outbox event, and writes `writeAuditLogTx`.
  - **Gap (`FIN-VOID-CONC-01`):** No `SELECT ... FOR UPDATE` on the `sales` row inside `tx` and no re-check of `sale.status === COMPLETED` / `sale.returns.length === 0` inside `tx`. A concurrent `createReturn()` and `cancelSale()` on the same `saleId` can both pass their pre-tx checks and execute in parallel, causing double stock restoration and simultaneous cash refund + bill void.

### 2.2 Returns & Stock Restoration (`returnService.ts`)
- **Authorization & Isolation (`apps/web/src/server/sales/returnService.ts:49-121`):**
  - Correctly verifies `canAuthorizeReturn` before idempotency lookup, returns uniform `NOT_FOUND` for foreign tenants (`AMB-SEC-04`), enforces same-store returns, and validates paying till (`posSessionId`) + `canHandleCash` for cash refunds.
- **Pricing & Khata Guard (`returnService.ts:123-176`):**
  - Correctly computes `paidForLineMinor = originalItem.lineTotalMinor - originalItem.lineDiscountMinor` and prorates by `returnReq.quantity / originalItem.quantity`.
  - Blocks cash refund exceeding `totalPaidMinor - previousRefundedCash` on Khata sales (lines 138–142), preventing cash extraction above collected cash.
- **Stock Restoration (`returnService.ts:185-216`):**
  - Atomically upserts `stock_levels` (`quantity + returnReq.quantity RETURNING quantity`) and creates `StockMovement` with `type: RETURN`.
- **Defects Identified:**
  1. **`FIN-RET-CONC-01` (HIGH):** Line 160 claims *"Serializable tx"*, but `db.$transaction()` uses default `READ COMMITTED` and never locks the parent `sales` row (`FOR UPDATE`). Two concurrent return requests (distinct idempotency keys) for the same `SaleItem` can both read `alreadyReturned = 0` and both succeed, refunding 2x the item value and restoring 2x stock.
  2. **`FIN-RET-KEY-01` (MEDIUM):** Line 212–214 sets `referenceId: sale.id` (instead of `newReturn.id`, which is created later at line 237) and `idempotencyKey: randomUUID()` (instead of deterministic `SALE_RETURN:${newReturn.id}:${originalItem.id}`), weakening audit traceability and movement-level idempotency.
  3. **Stock Lock Order (`FIN-RET-LOCK-01`, LOW):** `input.items` loop upserts `stock_levels` in caller-supplied order rather than `variantId ASC`, creating a potential deadlock with concurrent `createSale()` calls when a multi-item return contains variants in reverse order of `variantId ASC`.

### 2.3 Exchanges & Net Settlement (`exchangeService.ts`)
- **Current Implementation (`apps/web/src/server/sales/exchangeService.ts:57-224`):**
  - Validates `canAuthorizeReturn`, non-empty `returnItems`/`newLines`, and replay via `findExchange(tenantId, "EXC-" + idempotencyKey)`.
  - Reads `originalSale` + `returns` **outside** `db.$transaction` (lines 71–115).
  - Inside `db.$transaction` (lines 119–221): creates `SaleReturn` (without `SaleReturnPayment`), restores returned items via `applyStockMovement`, invokes `createSale({ tx, payment: { method: input.settlement.method } })`, writes `writeAuditLogTx`, and returns `netDifferenceMinor = newSaleTotalMinor - totalReturnCreditMinor`.
- **Critical Defects Identified (Reopening `FIN-DISTORT-01` as `FIN-EXCH-01` & `FIN-EXCH-02`):**
  1. **`FIN-EXCH-01` (CRITICAL — Financial Loss / Cash Drawer Distortion):**
     - `createSale()` at lines 166–180 receives no `exchangeCreditMinor` / net tender split. `saleService.ts` sets `processedPayments` to cover `totals.totalMinor` (100% of the replacement sale).
     - `SaleReturn` records `totalRefundMinor = totalReturnCreditMinor`, but writes **zero** `SaleReturnPayment` rows.
     - `cashRegister.ts:57-104` (`expectedDrawerCash` / `takings`) credits the drawer with `newSale.totalMinor` instead of `netDifferenceMinor`, overstating cash/UPI/card takings on every single exchange!
     - When `netDifferenceMinor < 0` (customer exchanges higher-value garment for lower-value garment and receives cash refund), `exchangeService.ts` performs **no drawer cash sufficiency check** (`expectedDrawerCash` is imported on line 8 and **unused**!) and records a positive payment of `newSale.totalMinor` instead of a cash refund of `|netDifferenceMinor|`.
     - **ERP / Accounting Impact:** `SaleCompleted` outbox fires for `newSale.totalMinor` as paid via `CASH/UPI/CARD`, while **no `SaleReturnCreated` outbox event is enqueued** at all in `exchangeService.ts`! That means ERPNext receives the new sale invoice as fully paid and **never receives the Credit Note for the returned garment**, causing silent revenue overstatement, GST output-tax over-remittance, and ERP inventory drift!
  2. **`FIN-EXCH-02` (HIGH — Discounted Bill Over-Credit):**
     - Lines 112 & 136 calculate `Math.round(saleItem.lineTotalMinor * (item.quantity / saleItem.quantity))` without subtracting `saleItem.lineDiscountMinor`. If a ₹1,000 garment had ₹200 bill discount (customer paid ₹800), exchanging it credits ₹1,000 (+₹200 direct financial loss).
  3. **`FIN-EXCH-CONC-01` (HIGH — No Parent Sale Row Lock):**
     - `originalSale` and `originalSale.returns` are queried outside `db.$transaction` (lines 71–98) with no `SELECT ... FOR UPDATE` on `sales`, permitting concurrent exchange/return over-crediting.

### 2.4 Khata Debt Creation & Reversal (`creditSalePosting.ts`, `saleCancelService.ts`, `customers.ts`)
- **Debt Creation (`apps/web/src/server/khata/creditSalePosting.ts`):**
  - Enforces runtime guard rejecting root `PrismaClient` (must run inside `tx`, lines 126–130).
  - Enforces credit mode (`BLOCKED` refused, `LIMITED` finite limit enforced at till, `UNLIMITED` disallowed at till in `saleService.ts:621`), phone verification / manager PIN override, company-scoped credit account, and `@@unique([tenantId, idempotencyKey])` on `khata_receivable_entries`.
  - **Policy Gap (`INT-POLICY-01`):** `saleService.ts:278-292` auto-creates/links a default `Company` for unmapped stores before checkout, making the `saleService.ts:510-515` unmapped-store Khata refusal unreachable. Requires Owner decision (see `PHASE-C.4-OWNER-DECISION-PACKET.md` Workstream C).
- **Debt Reversal on Void (`saleCancelService.ts:141-173`):**
  - Queries `DEBIT_CREDIT_SALE` entries for `saleId` inside `tx` and inserts immutable `CREDIT_REVERSAL` rows referencing the full 6-tuple parent pointer (`reversalOfId`, `reversalOfTenantId`, `reversalOfCompanyId`, `reversalOfCustomerId`, `reversalOfAccountId`, `reversalOfCurrency`) with deterministic `idempotencyKey: VOID_REVERSAL:${entry.id}`. Verified in unit + PG16 tests.
- **Debt Reversal on Partial Return & Balance Read Consistency (`FIN-KHATA-DRIFT-01`):**
  - `returnService.ts` prevents cash refunds above collected cash on Khata sales, but does not automatically post a `CREDIT_REVERSAL` / return credit entry into `khata_receivable_entries` for the returned portion of an unpaid credit sale.
  - `customers.ts:34-102` (`getCustomerDue`, `getCustomersDueBatch`) derives due balances from `sales` + `khata_payments` rather than `khata_receivable_entries`, risking display drift whenever ledger-level reversals or return credits occur.

### 2.5 Payment Allocation (`saleService.ts`, `cashRegister.ts`, `khataService.ts`)
- **Sale Payments (`saleService.ts:535-586, 657-665`):**
  - Supports multi-tender splits (`CASH`, `UPI`, `CARD`) plus optional `onAccountMinor` (Khata).
  - Enforces `paidMinor === requiredPayment`; overpayment (change tendered) is strictly permitted only when `CASH` is present (`saleService.ts:580-583`).
  - **Note on Change Handling:** `paidMinor` is capped at `requiredPayment` (`saleService.ts:586`), while individual `SalePayment.amountMinor` rows store `p.amountMinor` — verify whether cash tendered > bill total stores gross cash received or net cash kept in `sale_payments.amountMinor` (if gross cash is stored, `takings()` in `cashRegister.ts:86` overstates drawer cash by change given; requires verification/regression test).
- **Khata Repayment Allocation (`khata_payment_allocations`, `khata_advance_allocations`):**
  - Schema enforces composite scope uniqueness (`uq_kpa_full_scope`, `uq_kaa_full_scope`) preventing cross-company/cross-currency misallocation.

### 2.6 Audit Logging (`audit.ts`, `saleService.ts`, `returnService.ts`, `exchangeService.ts`, `saleCancelService.ts`)
- **Transactional Integrity (Phase C Verified):** All four core financial mutation services now invoke `writeAuditLogTx(tx, ...)` inside the active database transaction, eliminating post-commit silent audit loss (`RISK-AUD-01`).
- **Remaining Audit Gaps:**
  - `audit_logs` does not yet have cryptographic hash-chaining or DB-level `REVOKE UPDATE, DELETE` enforcement (tracked under `TSK-004` / DB least-privilege release blocker noted in `creditSalePosting.ts:118-119`).
  - `aiKey.ts:89,121,153` still uses non-transactional `writeAuditLog`, and customer phone unmasking (`AMB-SEC-02`) writes zero audit records because unmasking happens purely client-side.

### 2.7 Stock Movement & FIFO Cost/Price Tracking (`saleService.ts`, `returnService.ts`, `stockLedger.ts`)
- **Constraint Alignment (`CAP01-CHK-01`):** Outbound `SALE` movements write `unitCostMinor: null` (`saleService.ts:810`), satisfying PostgreSQL `stock_movements_unit_cost_check` (`apps/web/prisma/migrations/20261022144500_allow_opening_balance_unit_cost/migration.sql:7-21`), while `sale_items.unitCostMinor` (`saleService.ts:710`) pins weighted-average store cost at sale time.
- **FIFO Multi-MRP (`saleService.ts:820-845`):** `consumeOlderStock` links each `PendingPriceChange` consumption to the exact `movement.id` causation ID inside the sale transaction.
- **External Channel Risk (`INV-RACE-01`, HIGH):** `/api/v1/commerce/flipkart/webhook/route.ts` still bypasses `applyStockMovement()` and mutates `stock_levels.quantity` directly without movement ledger entries, breaking inventory reconciliation (`SUM(stock_movements.quantityDelta) != stock_levels.quantity`).

### 2.8 Transaction Rollback & Idempotency
- **Interactive Transaction Defaults (`apps/web/src/server/db.ts:10-24`):** Wraps `$transaction(fn)` with `maxWait: 10000` (10s) and `timeout: 30000` (30s).
- **Idempotency Protections:**
  - `sales`: `@@unique([tenantId, idempotencyKey])` — strong.
  - `sale_returns`: `@@unique([tenantId, idempotencyKey])` — strong; exchange uses `EXC-${idempotencyKey}` and `NEW_SALE_EXC-${idempotencyKey}`.
  - `stock_movements`: `@@unique([tenantId, idempotencyKey])` — strong on sales and voids, **weakened to `randomUUID()` on `returnService.ts:214`**.
  - `khata_receivable_entries`: `@@unique([tenantId, idempotencyKey])` — strong (`credit-sale:${sale.id}`, `VOID_REVERSAL:${entry.id}`).
- **Aborted Transaction Risk (`25P02`):** In `storeSetup.ts:116`, calling `ensureTenantCompany()` inside an interactive `tx` means any `P2002` inside `tx` immediately aborts the PostgreSQL transaction (`25P02`) unless replaced by `INSERT ... ON CONFLICT DO NOTHING` (`CONC-COMP-01`).

### 2.9 Outbox Delivery (`outbox.ts`, `outboxDispatcher.ts`, `outboxRunner.ts`)
- **Transactional Atomicity:** `SaleCompleted`, `SaleReturnCreated`, and `SaleVoided` are enqueued inside the same `tx` as the domain mutation (guaranteed commit-or-rollback atomicity).
- **Critical Gap in Exchanges (`FIN-EXCH-01`):** `exchangeService.ts` imports `enqueueOutboxEvent` (line 5) but **never calls it** for the `SaleReturn` half of an exchange! Only `SaleCompleted` (from `createSale`) is enqueued; ERPNext never receives the return credit note.
- **Delivery Semantics:** At-least-once via `FOR UPDATE SKIP LOCKED` + lease heartbeat (`LEASE_MS = 30_000`, `HEARTBEAT_MS = 10_000`) + strict per-tenant ordering (`blocked_tenants` CTE). Requires idempotent ERPNext consumers (verified for sales invoice lookup by `amburax_bill_number`).

---

## 3. Financial Integrity Risk Matrix

| Risk ID | Workflow | Severity | Potential Financial Loss | Data Inconsistency | Duplicate Operations | Concurrency Exposure | Required DB-Backed Regression Tests |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **`FIN-EXCH-01`** | Exchanges & Net Settlement + Outbox | **CRITICAL** | **High:** Till drawer overstated by `totalReturnCreditMinor` on every exchange; refund-difference exchanges record positive payment with no drawer sufficiency check; ERPNext overstates revenue & GST liability because return credit note is never enqueued. | `sale_payments` records full `newSale.totalMinor`; `sale_return_payments` has 0 rows; `expectedDrawerCash` diverges from physical cash; ERP lacks `SaleReturnCreated`. | Replay via `EXC-${idempotencyKey}` works, but original write is distorted. | High when combined with `FIN-EXCH-CONC-01`. | 1. Exchange where `new > return` (verify net cash payment + `expectedDrawerCash` delta = exact net diff).<br>2. Exchange where `new < return` (verify cash refund payment, drawer sufficiency check, negative net drawer delta).<br>3. Exchange where `new == return` (0 cash movement).<br>4. Verify outbox enqueues both replacement sale & return/exchange credit note atomically. |
| **`FIN-EXCH-02`** | Exchanges (Discounted Bills) | **HIGH** | **Direct Loss:** Exchanging discounted items refunds gross `lineTotalMinor` instead of `lineTotalMinor - lineDiscountMinor`, giving customer free discount value. | Exchange credit exceeds actual collected amount on original bill. | Low | Low | 1. Sale with 20% bill discount -> exchange 1 line -> assert `returnCreditMinor === lineTotalMinor - lineDiscountMinor` (matches `returnService.ts:174`). |
| **`CONC-COMP-01`** | Sale Creation (First-Ever Checkout) | **CRITICAL** | **Revenue Loss / Failed Checkouts:** Concurrent first-ever checkouts fail with HTTP 500 (`P2002` / cascade `40P01` deadlock); onboarding `storeSetup.ts` risks `25P02` tx abort. | Orphan retries or blocked checkout lanes on new tenants. | Possible cashier double-charge if client retries with new key after 500. | **Critical:** Reproduced in live PG16 (`sales.test.ts` 4b/4c, `posSession.test.ts:694,716`). | 5-scenario PG16 concurrency suite (`PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md` §7): 10x concurrent `ensureTenantCompany`, concurrent `createSale` same/distinct keys, inside interactive `tx` (`25P02` guard), multi-tenant isolation. |
| **`FIN-RET-CONC-01`** | Returns & Exchanges Over-Return | **HIGH** | **Direct Loss:** Two concurrent returns (or return + exchange) on the same `SaleItem` with different idempotency keys can refund > 100% of sold quantity. | `SUM(sale_return_items.quantity) > sale_items.quantity`; stock inflated above sold units. | Different keys bypass `sale_returns` idempotency unique index. | **High:** `returnService.ts:146` runs `READ COMMITTED` without `SELECT ... FOR UPDATE` on `sales`; `exchangeService.ts:71` reads outside `tx`. | 1. `Promise.all` two `createReturn` calls (distinct keys) for full qty of same `SaleItem` -> assert exactly 1 succeeds, 1 rejects.<br>2. `Promise.all` `createReturn` + `processExchange` on same `SaleItem` -> assert exactly 1 succeeds. |
| **`FIN-VOID-CONC-01`** | Sale Cancellation vs Return Race | **MEDIUM** | **Direct Loss:** Concurrent `cancelSale` + `createReturn` can both pass pre-tx guards, voiding the bill AND issuing a cash refund + double stock restoration. | `Sale.status = VOIDED` with attached `COMPLETED` `SaleReturn`; stock inflated by `2 * qty`. | Duplicate `cancelSale` guarded by `SALE_VOID` movement key, but void+return is unguarded. | **Medium:** Pre-tx status/return check in `saleCancelService.ts:44-75` without `FOR UPDATE` on `sales`. | 1. `Promise.all` `cancelSale` + `createReturn` on same `saleId` -> assert mutually exclusive outcome (either voided with 0 returns, or completed with return and `HAS_RETURNS` rejection).<br>2. Concurrent double `cancelSale` -> assert clean `ALREADY_VOIDED` without 500 error. |
| **`INV-RACE-01`** | Marketplace Stock Deduction (Flipkart) | **HIGH** | **Stockout / Oversell:** Unrecorded raw decrement bypasses stock ledger and reservation checks. | `stock_levels.quantity != SUM(stock_movements.quantityDelta)`. | Webhook replay can double-decrement without movement idempotency key. | **High:** Concurrent POS sale + Flipkart webhook on same variant. | 1. Concurrent Flipkart webhook + `createSale` -> verify ledger sum equals `stock_levels.quantity` and webhook replay is idempotent. |
| **`FIN-KHATA-DRIFT-01`** | Khata Balance Read vs Ledger | **MEDIUM** | **Credit Over-Extension / Customer Dispute:** UI/search `getCustomerDue()` ignores `khata_receivable_entries` non-void adjustments/reversals; partial Khata returns do not auto-post ledger credit. | `getCustomerDue()` (`sales - khata_payments`) diverges from `SUM(khata_receivable_entries)`. | Low | Low | 1. Credit sale -> partial return -> verify Khata receivable ledger matches `getCustomerDue()` and customer statement.<br>2. Credit sale -> void -> verify both `khata_receivable_entries` net = 0 and `getCustomerDue() === 0`. |
| **`FIN-RET-KEY-01` / `LOCK-01`** | Return Movement Traceability & Lock Order | **LOW** | None direct; complicates forensic reconciliation and risks rare deadlock under multi-line return + sale contention. | `stock_movements.referenceId` points to `sale.id` instead of `saleReturn.id`; random UUID key. | Retry inside same tx cannot deduplicate movement by key. | **Low:** Unsorted `variantId` upsert loop in `returnService.ts:150-217`. | 1. Multi-variant return in reverse `variantId` order concurrent with `createSale` -> assert 0 deadlocks and deterministic `SALE_RETURN:${returnId}:${itemId}` keys. |
| **`CAP01-CHK-01`** | Sale Outbound Cost Constraint | **MEDIUM (Mitigated, Awaiting Ratification)** | None when `unitCostMinor: null` is retained; reverting it breaks all checkout writes with PG `23514` check violation. | Preserved: `sale_items.unitCostMinor` holds exact pinned cost. | None | None | Verified 11/11 in `costPinSupplierReturn.test.ts` on live PG16. |

---

## 4. Recommended Remediation Sequencing (Financial Integrity)

1. **Immediate (Owner Approval Required):**
   - **Ratify `CAP01-CHK-01`** (`saleService.ts:810`) to preserve PG16 constraint compliance and cost pinning.
   - **Approve & Apply `CONC-COMP-01`** (`tenantCompany.ts` atomic `INSERT ... ON CONFLICT DO NOTHING`) to eliminate live checkout `P2002`/`40P01` failures.
2. **Urgent Financial Correctness (Separate Owner Approval — Business Logic):**
   - **Remediate `FIN-EXCH-01` & `FIN-EXCH-02` (`exchangeService.ts`):** Net replacement payment against return credit (or record explicit `EXCHANGE_CREDIT` tender / `SaleReturnPayment`), subtract `lineDiscountMinor` in return credit calculation, enforce `expectedDrawerCash` check when `netDifferenceMinor < 0`, and enqueue `SaleReturnCreated` (or dedicated `SaleExchanged` ERP adapter event) transactionally.
   - **Harden Row Locking (`FIN-RET-CONC-01` & `FIN-VOID-CONC-01`):** Acquire `SELECT "id", "status" FROM "sales" WHERE "id" = $1 AND "tenantId" = $2 FOR UPDATE` inside `db.$transaction` in `returnService.ts`, `exchangeService.ts`, and `saleCancelService.ts`, sort return variants by `variantId ASC`, and use deterministic movement idempotency keys referencing `saleReturn.id`.
3. **Pre-Production Inventory & Ledger Consistency:**
   - Route Flipkart webhook (`INV-RACE-01`) through `applyStockMovement()`.
   - Reconcile `getCustomerDue()` (`FIN-KHATA-DRIFT-01`) against `khata_receivable_entries` and define partial-return Khata credit reversal semantics alongside Owner decision on `INT-POLICY-01`.
   - Complete external CA statutory GST sign-off (`TSK-018`) before any production deployment.

---

**Certified by:**  
AGENT 00 — Master Engineering Orchestrator  
*(Independent Read-Only Financial Integrity Review — Zero Business Logic Modified)*
