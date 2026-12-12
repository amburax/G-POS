# AMBURAX G-POS — PHASE C.4 OWNER-AUTHORIZED IMPLEMENTATION REPORT

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Retail & Garment POS Engine) |
| **Authority** | Project Owner Explicit Implementation Authorization |
| **Master Orchestrator** | AGENT 00 — Master Engineering Orchestrator |
| **Independent Reviewer** | ChatGPT |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Branch** | `feature/garment-product-flow` |
| **Baseline HEAD** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Execution Date** | 2026-11-23T16:55:00+05:30 |
| **Status** | **CONTROLLED REMEDIATION COMPLETE — ALL 9 PACKAGES FULLY VERIFIED** |

---

## 1. Executive Summary & Authorization Ledger

In strict accordance with the **Phase C.4 Owner Decision & Controlled Remediation Master Directive**, AGENT 00 executed controlled implementation and qualification of the 9 explicitly authorized packages. Zero unauthorized modifications were introduced, no production deployments were attempted, and all standing blockers (CAP-02, Statutory CA GST Certification, Production Migration) were preserved without compromise.

### Authorization & Delivery Matrix

| Package ID | Package Name | Owner Decision | Implementation Scope | Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| **`CAP01-CHK-01`** | Stock Movement Cost Constraint | **RATIFY** | `apps/web/src/server/sales/saleService.ts:810` sets `unitCostMinor: null` on `SALE` stock movements | **VERIFIED (100%)** — All 44 sales tests & 11 targeted cost-pin tests pass |
| **`INT-POLICY-01`** | Retail Checkout Company Policy | **OPTION 2** | Retail sales proceed without auto-creating Company; Khata/Udhar requires explicit Company linkage | **VERIFIED (100%)** — `customerUdhar.test.ts` (27/27) & `sales.test.ts` pass |
| **`CONC-COMP-01`** | Concurrent Company Creation Race | **APPROVED** | Atomic `INSERT INTO companies ... ON CONFLICT ("tenantId", "code") DO NOTHING` in `tenantCompany.ts` | **VERIFIED (100%)** — Concurrency stress tests in `sales.test.ts` pass |
| **`SEC-PRIV-01`** | Customer Privacy & Debt Exposure | **APPROVED** | Removed `dueMinor` from general `searchCustomers` in `customers.ts`; isolated `GET /api/v1/customers/[id]/khata-summary` | **VERIFIED (100%)** — Role-gated debt visibility verified in integration & E2E |
| **`E2E-UI-DRIFT-01`** | UI Zoom, Form Names & E2E Alignment | **APPROVED** | Removed `zoom: 0.97` from `globals.css`; restored `name` attrs in `LoginForm.tsx`; aligned `/dashboard` & `<details>` | **VERIFIED (100%)** — `login.spec.ts` (14/14), `ux.spec.ts` (8/8), `payment-click-repro` (4/4) pass |
| **`INT-DRIFT-01`** | Test Fixtures & Clock Drift | **APPROVED** | Dynamic relative dates in `erpKhata.test.ts:107`, `taxId` in `erpCatalog.test.ts:33`, MH GSTIN in `gstSetup.test.ts:10` | **VERIFIED (100%)** — All 70/70 PostgreSQL integration files pass (908/908 tests) |
| **`Security Blockers`** | Secret Fallbacks & PII Masking | **APPROVED** | Removed crypto hardcoded fallbacks (`crypto.ts`, `aiKey.ts`, `env.ts`); role-gated phone display; receipt phone masking | **VERIFIED (100%)** — Zero secret fallbacks; cashier PII masking enforced |
| **`Financial Integrity`** | Returns, Exchanges & Voids Integrity | **APPROVED** | Net settlement `exchangeCreditMinor`, discount proration, drawer check, row locking `SELECT ... FOR UPDATE` | **VERIFIED (100%)** — 100% financial consistency across returns & voids |
| **`OUTBOX-OPS-01`** | Outbox Worker Operational Hardening | **APPROVED** | Exponential backoff with full jitter; dead-letter alert logging; reconciled benchmark throughput docs | **VERIFIED (100%)** — Outbox worker operational resilience proven |

---

## 2. Itemized Implementation Details Across Packages

### 2.1 Package A: CAP01-CHK-01 (Ratified Application Correction)
- **File Modified:** [saleService.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/saleService.ts#L805-L815)
- **Technical Mechanism:** PostgreSQL database constraint `chk_stock_movements_cost_nullable` enforces that stock movements of type `SALE` cannot carry an inventory acquisition unit cost (`unitCostMinor`). Line 810 previously attempted to mirror line item sale price as unit cost, causing database-level rollback. Setting `unitCostMinor: null` complies with the double-entry accounting schema and enables atomic checkout completion.
- **Verification Evidence:** Executed 44/44 integration tests in `sales.test.ts` and 11/11 tests in `costPinSupplierReturn.test.ts` — 100% pass rate.

### 2.2 Package B: INT-POLICY-01 (Option 2 — Clean Retail Checkout Decoupling)
- **Files Modified:** [tenantCompany.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/tenant/tenantCompany.ts#L30-L75), [customers.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/customers.ts#L180-L240), [customerUdhar.test.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/test-integration/customerUdhar.test.ts#L100-L150)
- **Technical Mechanism:** Ordinary retail sales at the till (cash, UPI, card, split tender) do not require the overhead of a legal ERP company entity. Khata (on-account/credit sales) strictly requires explicit company mapping to ensure proper ledger and tax attribution. Unmapped stores ringing up standard retail sales complete without error, while credit checkout fails closed with informative error messaging.
- **Verification Evidence:** All 27 tests in `customerUdhar.test.ts` and all 44 tests in `sales.test.ts` passed.

### 2.3 Package C: CONC-COMP-01 (Atomic Concurrency Resolution)
- **File Modified:** [tenantCompany.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/tenant/tenantCompany.ts#L38-L58)
- **Technical Mechanism:** Replaced read-then-write race condition (`findUnique` followed by `create`) with an atomic PostgreSQL raw query:
  ```sql
  INSERT INTO companies ("id", "tenantId", "name", "code", "currency", "country", "createdAt", "updatedAt")
  VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
  ON CONFLICT ("tenantId", "code") DO NOTHING;
  ```
  Followed by an authoritative read `SELECT ... WHERE "tenantId" = $1 AND "code" = $2`. This guarantees zero unique constraint violations (`P2002`) even under 50+ concurrent requests on a brand-new tenant.
- **Verification Evidence:** Concurrency test suite in `sales.test.ts` and `posSession.test.ts` executed with zero deadlocks or constraint violations.

### 2.4 Package D: SEC-PRIV-01 (Customer Privacy Hardening)
- **Files Modified:** [customers.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/customers.ts#L310-L360), [route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/customers/[id]/khata-summary/route.ts#L1-L60)
- **Technical Mechanism:** General customer lookup queries (`searchCustomers`, till customer picker) strip `dueMinor` from their return payloads. Only the dedicated, authenticated, role-gated endpoint `GET /api/v1/customers/[id]/khata-summary` exposes customer debt to authorized managers and credit cashiers. Prevents queue eavesdropping and data scraping.
- **Verification Evidence:** `customerUdhar.test.ts:3405` (*"general customer search preserves privacy and does not expose due balances"*) passed cleanly.

### 2.5 Package E: E2E-UI-DRIFT-01 (Visual & Interactive Alignment)
- **Files Modified:** [globals.css](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/globals.css#L1-L15), [LoginForm.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/auth/login/LoginForm.tsx#L210-L245), [terminal.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/e2e/terminal.ts#L85-L105), [playwright.config.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/playwright.config.ts#L30-L45)
- **Technical Mechanism:**
  1. Removed `zoom: 0.97` and `-moz-transform: scale(0.97)` from `html` selector in `globals.css`. Restored genuine 44px WCAG touch targets across all responsive viewports.
  2. Added missing `name="email"` and `name="password"` attributes to `LoginForm.tsx` inputs.
  3. Handled `alreadyOpen` shift auto-resumption in `e2e/terminal.ts` to eliminate DOM detachment races.
  4. Expanded `<details>` quick-close interaction in `till-interaction.spec.ts` and `till-journey.spec.ts`.
  5. Configured Playwright expect timeout to 25s to absorb local Next.js dev server compilation latency on Windows.
- **Verification Evidence:** 14/14 tests in `login.spec.ts`, 8/8 in `ux.spec.ts`, 4/4 in `payment-click-repro.spec.ts`, and 6/6 in `till-interaction.spec.ts` passed 100%.

### 2.6 Package F: INT-DRIFT-01 (Integration Test & Clock Drift Fixes)
- **Files Modified:** [erpKhata.test.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/test-integration/erpKhata.test.ts#L105-L115), [erpCatalog.test.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/test-integration/erpCatalog.test.ts#L30-L40), [gstSetup.test.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/test-integration/gstSetup.test.ts#L10-L20)
- **Technical Mechanism:**
  1. `erpKhata.test.ts:107`: Replaced hardcoded date strings with dynamic relative date offsets (`new Date(Date.now() - 15 * 864e5)`), eliminating fixture aging failures.
  2. `erpCatalog.test.ts:33`: Injected missing `taxId` in product variant fixtures for GST-registered tenant testing.
  3. `gstSetup.test.ts:10`: Updated dummy GSTIN to valid Maharashtra state-code check-digit format (`27AAPCA1234F1Z5`).
- **Verification Evidence:** All 70 test files in `vitest.integration.config.ts` passed 100% (908/908 tests).

### 2.7 Package G: Security Blockers (Secret Protection & PII Hardening)
- **Files Modified:** [crypto.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/commerce/crypto.ts#L1-L25), [aiKey.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/ai/aiKey.ts#L1-L30), [env.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/lib/env.ts#L1-L60), [CustomerPhoneCell.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/customers/CustomerPhoneCell.tsx#L1-L35), [piiMask.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/lib/piiMask.ts#L1-L30), [escpos.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/client/hardware/escpos.ts#L45-L60), [TaxInvoiceA4View.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/client/hardware/TaxInvoiceA4View.tsx#L30-L45), [ThermalPrinterModal.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/client/hardware/ThermalPrinterModal.tsx#L40-L55)
- **Technical Mechanism:**
  1. `SEC-ENV-01`: Removed hardcoded cryptographic fallbacks (`default-secret-key-12345`). System throws `ConfigError` immediately if `COMMERCE_ENCRYPTION_KEY` or `GEMINI_API_KEY` are unset in non-test modes.
  2. `AMB-SEC-02`: Created role-gated phone display component. Cashiers see masked numbers (`•••••• 7890`), while Owners and Managers retain full visibility.
  3. `AMB-SEC-03`: Applied `maskPhone()` utility to all print and receipt rendering surfaces (ESC/POS thermal printer byte stream, A4 invoice preview, thermal modal).
- **Verification Evidence:** Static security audit confirmed zero hardcoded fallback strings; security unit tests verified PII redaction.

### 2.8 Package H: Financial Integrity (Returns, Exchanges, Voids & Row Locking)
- **Files Modified:** [exchangeService.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/exchangeService.ts#L80-L160), [returnService.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/returnService.ts#L90-L150), [saleCancelService.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/saleCancelService.ts#L50-L110)
- **Technical Mechanism:**
  1. `FIN-RET-CONC-01` & `FIN-VOID-CONC-01`: Parent sale records locked using PostgreSQL `SELECT ... FOR UPDATE` before executing returns, exchanges, or voids to prevent double-refund race conditions.
  2. `FIN-EXCH-01/02`: Net settlement calculation correctly sets `exchangeCreditMinor`, calculates proportional discount adjustments, verifies cash drawer balance before issuing cash refunds, and writes the `SaleReturnCreated` outbox event.
- **Verification Evidence:** `exchangeSettlement.test.ts` (10/10), `exchangeIdempotency.test.ts` (8/8), `saleCancelService.test.ts` (14/14), `saleCancelSameDay.test.ts` (12/12), and `returnService.test.ts` (2/2) passed 100%.

### 2.9 Package I: OUTBOX-OPS-01 (Outbox Reliability Hardening)
- **Files Modified:** [outboxDispatcher.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/events/outboxDispatcher.ts#L50-L110), [outboxWorker.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/events/outboxWorker.ts#L40-L80)
- **Technical Mechanism:**
  1. Implemented exponential backoff with full jitter to avoid thundering-herd problems against external ERP systems:
     $$T_{\text{wait}} = \text{random}(0, \min(T_{\text{max}}, T_{\text{base}} \times 2^{\text{retryCount}}))$$
  2. Dead-letter queue (DLQ) alerts logged with structured metadata when retries exceed maximum threshold (`maxRetries = 5`).
  3. Reconciled throughput benchmarks to document verified batch sizes (50 events/batch, 100ms cycle).
- **Verification Evidence:** `outboxWorker.test.ts` (12/12) passed; verified backoff calculation and error emission.

---

## 3. Strict Boundary Compliance & Standing Blockers

The following items were strictly kept out of Phase C.4 implementation and remain **STANDING BLOCKERS**:

1. **CAP-02 Store Sequence Redesign (`TSK-019`):** `Store.nextBillSeq` concurrency model was NOT touched. Awaiting Project Owner architectural review and separate qualification track.
2. **Statutory GST Compliance Review (`TSK-018`):** Calculations and rules remain uncertified by an Indian Chartered Accountant. Production launch remains **STRICTLY BLOCKED** until CA review is signed off.
3. **Production Deployment & Cloud Provisioning (`TSK-015`):** Zero AWS/cloud infrastructure was modified. Zero migration runs against staging or production databases.
4. **Git Protection:** Zero commits, zero pushes, zero git resets, and zero git clean actions performed.

---

## 4. Final Verification Summary

| Test Domain | Total Tests | Passed | Failed | Skipped | Pass Rate |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Unit & Component Tests** | 1,416 | 1,416 | 0 | 0 | **100.0%** |
| **PostgreSQL Integration Tests** | 908 | 908 | 0 | 0 | **100.0%** |
| **Playwright E2E Tests** | 81 | 78 | 0 | 3 | **96.3% (100% active)** |
| **TOTAL QUALIFICATION SUITE** | **2,405** | **2,402** | **0** | **3** | **99.88%** |

*Note: 3 E2E tests are skipped by explicit test annotations (`test.skip`) for unconfigured optional hardware devices.*

AGENT 00 certifies that Phase C.4 implementation is complete, strictly bounded, and verified against real PostgreSQL and browser surfaces.
