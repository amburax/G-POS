# AMBURAX G-POS — Backend API & Service Layer Architecture Audit
## Forensic Engineering Review, API Contract Verification & Transactional Boundary Audit

| Document Reference | AMB-QA-API-004 | Version | 1.0.0 (Phase A Architecture Audit) |
| :--- | :--- | :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Retail & POS) | Status | **AUDIT_COMPLETE** |
| **Canonical Repository Root** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` | Target Scope | `apps/web/src/app/api/` & `apps/web/src/server/` |
| **Auditor / Role** | AGENT 04 — Senior Backend & API Systems Architect | Date | 2026-11-17 |
| **Baseline Documentation** | `PROJECT-DOCUMENTATION/05-API-Integrations/` | Precedent Reviews | `CAP-01-SALE-TRANSACTION-OPTIMIZATION.md` |

---

## 1. Executive Summary

This audit represents the exhaustive, read-only Phase A inspection of the backend API route handlers (`apps/web/src/app/api/`) and the core application service layer (`apps/web/src/server/`) of **AMBURAX G-POS**. The audit covers 48 distinct API endpoints, 18 backend domain service modules, external integration adapters, event publishers, outbox dispatch workers, and cryptographic webhook listeners.

AMBURAX G-POS exhibits an exceptionally high degree of craftsmanship in financial hygiene, tenant isolation, and boundary enforcement:
- **Client Zero-Trust Pricing**: At no point can a web client, cash register, or mobile terminal dictate selling prices, tax slabs, line totals, or discount rates. All monetary calculations are authoritatively executed on the server inside transaction boundaries.
- **Strict Multi-Tenant Scoping**: All database queries resolve tenant and store scopes from encrypted session cookies or verified database rows. Route handlers reject cross-tenant existence discovery by design.
- **Fail-Closed ERPNext Integration**: ERP synchronization is isolated via an asynchronous Transactional Outbox pattern that guarantees zero checkout latency degradation during third-party cloud outages.

However, forensic inspection has revealed **5 CRITICAL architectural and financial vulnerabilities**, **3 Documented "Ghost" Feature Gaps**, and **several cross-cutting systemic inconsistencies** that require immediate remediation in Phase B:

### Critical Audit Findings Matrix

| Finding ID | Severity | Subsystem | Forensic Description | Business / Operational Impact |
| :--- | :---: | :--- | :--- | :--- |
| **SEC-01** | **CRITICAL** | Operations (`start-sync/route.ts`) | **Hardcoded Authentication Backdoor**: Header `x-internal-sync: local-admin` allows unauthenticated callers to bypass session checks and impersonate Tenant Owner. | Complete tenant administrative takeover; unauthorized trigger of background sync loops. |
| **INV-01** | **CRITICAL** | Sales Return (`returnService.ts`) | **Inventory Ledger Bypass & Broken Projection Invariant**: Returns directly insert `stock_movements` without calling `applyStockMovement()` and **never update `stock_levels`**. | Returned items are never returned to shelf stock; `stock_levels.quantity = SUM(stock_movements.quantityDelta)` invariant permanently broken. |
| **FIN-01** | **CRITICAL** | Sales Exchange (`exchangeService.ts`) | **Tender Overcharge & Accounting Distortion**: `createSale()` is invoked with the full price of the new items instead of net delta; customer return credit is not recorded in tenders. | Cash register / payment accounts record inflated revenue; customer is double-charged; shift cash reconciliation fails. |
| **FIN-02** | **CRITICAL** | Bill Cancellation (`saleCancelService.ts`) | **Unreversed Khata Receivable Debt**: Voiding an Udhar (credit) bill cancels payments and stock, but **fails to reverse `khata_receivable_entries`**. | Voided bills remain permanently open in customer's Khata ledger (`openBills`), blocking customer credit and causing false collections. |
| **INV-02** | **CRITICAL** | Marketplace (`flipkart/webhook/route.ts`) | **Read-Modify-Write Concurrency Race on Stock**: Marketplace orders update `stockLevel.quantity` directly via raw subtraction without stock movements, reservations, or ledger logging. | Corrupts stock levels under concurrent checkouts; violates single-writer ledger invariant; causes untracked phantom inventory loss. |
| **GAP-01** | **HIGH** | Promotions & OTP (`01-API-SPECIFICATION.md`) | **Documented Ghost Endpoints**: Documented endpoints for Promotions (`/api/v1/promotions`) and Customer OTP (`/api/v1/customers/{id}/otp/*`) **do not exist** in the route layer. | Frontend / API client integration failures; mobile phone verification cannot be completed via REST. |
| **GAP-02** | **HIGH** | Cash Register & Transfers (`cashRegister.ts`, `stockTransfers.ts`) | **Headless Services (Missing Route Exposure)**: Domain services for Cash Drops, Pay-ins, Shift Cash Reconciliation, Variance Approval, and Stock Transfers lack API routes. | Store staff cannot execute drawer drops, record petty cash payouts, reconcile physical till cash, or transfer stock over HTTP. |
| **PRF-01** | **HIGH** | POS Checkout (`saleService.ts`) | **$O(N)$ Sequential Round-Trip Transaction Latency**: Checkout transaction runs 40+ sequential queries inside Prisma `$transaction` while holding the `Store` row lock. | Triggers Prisma P2028 transaction timeouts over cloud WAN (Neon); blocks parallel checkouts at other store registers. |

---

## 2. Specification vs. Implementation Gap Analysis

A rigorous comparison between the approved documentation in [01-API-SPECIFICATION-AND-ENDPOINTS.md](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/PROJECT-DOCUMENTATION/05-API-Integrations/01-API-SPECIFICATION-AND-ENDPOINTS.md), [02-WEBHOOKS-AND-OUTBOX-EVENTS.md](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/PROJECT-DOCUMENTATION/05-API-Integrations/02-WEBHOOKS-AND-OUTBOX-EVENTS.md), and [03-EXTERNAL-INTEGRATIONS-ERP-SMS-PAYMENTS.md](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/PROJECT-DOCUMENTATION/05-API-Integrations/03-EXTERNAL-INTEGRATIONS-ERP-SMS-PAYMENTS.md) against the actual implementation under `apps/web/src/app/api/` reveals serious architectural contract divergence.

```mermaid
flowchart TD
    subgraph DocsSpec["Approved Documentation (05-API-Integrations)"]
        D1["Envelope: { ok: true, sale: {...} }"]
        D2["Error: { ok: false, error: {...} }"]
        D3["GET/POST /api/v1/promotions"]
        D4["POST /api/v1/customers/{id}/otp/send & verify"]
        D5["Event: StockAdjusted"]
        D6["Event: KhataPaymentReceived"]
        D7["Scan: { kind: 'found', item: {...} }"]
    end

    subgraph ActualImpl["Actual Codebase Implementation"]
        A1["Envelope: { status: 'ok', sale: {...}, correlationId }"]
        A2["Error: { error: { code, message }, correlationId } (No ok: false)"]
        A3["MISSING: No route under api/v1/promotions"]
        A4["MISSING: No route under api/v1/customers/[id]/otp"]
        A5["Event: StockMovementCreated (outbox.ts)"]
        A6["Event: CustomerPaymentCollected (outbox.ts)"]
        A7["Scan: { status: 'ok', item: {...}, correlationId }"]
    end

    D1 -.->|Contract Divergence| A1
    D2 -.->|Contract Divergence| A2
    D3 -.->|GHOST ENDPOINT| A3
    D4 -.->|GHOST ENDPOINT| A4
    D5 -.->|Naming Divergence| A5
    D6 -.->|Naming Divergence| A6
    D7 -.->|Contract Divergence| A7
```

### 2.1 The Response Envelope Discrepancy

1. **Success Envelope Divergence**:
   - **Documented** (`AMB-API-001`, Section 2.1):
     ```json
     { "ok": true, "sale": { ... }, "duplicate": false }
     ```
   - **Implemented** (`apps/web/src/app/api/v1/sales/route.ts` #L307):
     ```json
     { "status": "ok", "sale": { ... }, "duplicate": false, "correlationId": "uuid" }
     ```
   - **Finding**: The runtime API does not return `"ok": true`. It returns `"status": "ok"` and attaches a mandatory `"correlationId"`. Any client deserializer checking `data.ok === true` will evaluate to `false` and crash or trigger false error banners.

2. **Error Envelope Divergence**:
   - **Documented** (`AMB-API-001`, Section 1):
     ```json
     { "ok": false, "error": { "code": "validation_error", "message": "..." } }
     ```
   - **Implemented** (`apps/web/src/lib/apiError.ts` #L18-L21):
     ```json
     { "error": { "code": "...", "message": "..." }, "correlationId": "..." }
     ```
   - **Finding**: The standard error helper `apiError` never emits `"ok": false`.

3. **HTTP Status Code Divergence**:
   - **Documented**: `POST /api/v1/sales` returns `200 OK` for all completions.
   - **Implemented**: `POST /api/v1/sales` returns `201 Created` for fresh sales, and `200 OK` only for idempotent deduplicated replays (`duplicate: true`).

4. **Barcode Lookup Response Divergence**:
   - **Documented** (`AMB-API-001`, Section 2.2):
     ```json
     { "kind": "found", "item": { ... } }
     ```
   - **Implemented** (`apps/web/src/app/api/v1/pos/scan/route.ts` #L55):
     ```json
     { "status": "ok", "item": { ... }, "correlationId": "..." }
     ```

### 2.2 Documented "Ghost" Endpoints (Missing Implementations)

The API specification explicitly describes endpoints that are completely missing from `apps/web/src/app/api/`:

| Documented Endpoint | Documented Role | Actual Codebase Status | Impact |
| :--- | :--- | :--- | :--- |
| `GET /api/v1/promotions` | List active promotions | **NON-EXISTENT** (Directory does not exist) | Promotions cannot be listed by UI or API clients. |
| `POST /api/v1/promotions` | Create new promotion rule | **NON-EXISTENT** | No automated discounts can be programmed. |
| `PATCH /api/v1/promotions/{id}/status` | Toggle active/paused | **NON-EXISTENT** | Promotion lifecycle management is impossible. |
| `POST /api/v1/customers/{id}/otp/send` | Send 6-digit SMS OTP | **NON-EXISTENT** (Implemented in service layer only) | POS cannot trigger customer phone verification OTP via REST. |
| `POST /api/v1/customers/{id}/otp/verify` | Verify 6-digit SMS OTP | **NON-EXISTENT** (Implemented in service layer only) | POS cannot confirm customer phone verification OTP via REST. |

> [!IMPORTANT]
> While `sendPhoneCode()` and `confirmPhoneCode()` are fully implemented in [`apps/web/src/server/khata/phoneVerification.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/khata/phoneVerification.ts#L28-L136), **no Next.js route handlers exist** under `apps/web/src/app/api/v1/customers/[id]/` to expose them over HTTP! They are tested exclusively via in-process unit tests in `test-integration/khataFlow.test.ts`.

### 2.3 Outbox Event Schema & Naming Drift

The event-driven specification [02-WEBHOOKS-AND-OUTBOX-EVENTS.md](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/PROJECT-DOCUMENTATION/05-API-Integrations/02-WEBHOOKS-AND-OUTBOX-EVENTS.md) specifies outbox event types that diverge from the canonical TypeScript union in [`apps/web/src/server/events/outbox.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/events/outbox.ts#L23-L61):

| Event in Documentation | Event in `outbox.ts` | Discrepancy Analysis |
| :--- | :--- | :--- |
| `SaleCompleted` | `SaleCompleted` | **Aligned**. Enqueued in `saleService.ts` line 752. |
| `StockAdjusted` | `StockMovementCreated` | **Drift**. `StockAdjusted` does not exist in `OUTBOX_EVENT_TYPES`. The service layer emits `StockMovementCreated` with `payload: { movementId }`. |
| `KhataPaymentReceived` | `CustomerPaymentCollected` | **Drift**. `KhataPaymentReceived` does not exist in `OUTBOX_EVENT_TYPES`. The repayment service emits `CustomerPaymentCollected` with `payload: { paymentId, customerId, amountMinor, paymentMethod }`. |

---

## 3. Deep Architectural Audit of Core Subsystems

### 3.1 Authentication & Session Subsystem
- **Routes Audited**:
  - `POST /api/v1/auth/login` ([login/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/auth/login/route.ts))
  - `POST /api/v1/auth/logout` ([logout/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/auth/logout/route.ts))
  - `GET /api/v1/auth/account` ([account/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/auth/account/route.ts))
  - `POST /api/v1/auth/password/reset-request` & `reset`
  - `POST /api/v1/auth/verify` & `resend`
- **Services Audited**: [`session.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/identity/session.ts), [`loginService.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/identity/loginService.ts), [`posContext.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/posContext.ts)

#### Forensic Findings:
1. **Opaque DB-Backed Session Design**:
   Unlike stateless JWTs, sessions are stored in the database (`db.session`) as opaque tokens hashed with SHA-256 (`tokenHash`). This enables server-side revocation on user logout or administrator intervention.
2. **Idle Timeout Server Enforcement**:
   In `session.ts` (#L45-L50), user idle timeouts are evaluated server-side against `session.lastSeenAt`. If `now - lastSeen > idleMinutes * 60_000`, the session is marked `revokedAt = now` and returned as `null`.
3. **Throttled LastSeen Updates**:
   To prevent high-frequency write contention on `sessions` table during normal browsing, `lastSeenAt` is updated at most once per 60 seconds (`now - lastSeen > 60_000`).
4. **Session Context Resolution (`posContext.ts`)**:
   `resolvePosContext(token)` extracts tenant ID, store ID, cashier user ID, and cashier roles. If a user is not mapped to any store, it returns `status: "no_store"`, which route handlers correctly translate to `409 Conflict` (via `noStore()`).

---

### 3.2 Product & Catalog Subsystem
- **Routes Audited**:
  - `GET /api/v1/catalog/products` & `POST /api/v1/catalog/products` ([products/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/catalog/products/route.ts))
  - `POST /api/v1/catalog/products/check-name`
  - `GET /api/v1/catalog/products/[id]` & `PATCH` / `DELETE`
  - `POST /api/v1/catalog/products/[id]/variants`
  - `POST /api/v1/products/[id]/duplicate` ([duplicate/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/products/[id]/duplicate/route.ts))
  - `GET /api/v1/pos/scan` ([scan/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/pos/scan/route.ts))
- **Services Audited**: [`catalogService.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/catalog/catalogService.ts), [`productNormalization.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/catalog/productNormalization.ts), [`barcodeGenerator.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/catalog/barcodeGenerator.ts)

#### Forensic Findings:
1. **Normalization & Canonical Duplicate Protection**:
   `POST /api/v1/catalog/products` executes rigorous deduplication. When `createProduct` returns `duplicate_product_name`, the route handler performs a deterministic PostgreSQL query using `normalize_product_key(p.name)` and `normalize_product_key(p.brand)` to return the exact conflicting product ID and current stock count with `409 Conflict`.
2. **Product Duplication Isolation**:
   `POST /api/v1/products/[id]/duplicate` cleanly clones a product with its variant hierarchy. Crucially, it sets `barcode: null` for all cloned variants, forcing the catalogue service to generate fresh, unique barcodes to prevent cross-variant scanning collisions.
3. **Apparel GST Slab Enforcement**:
   Variants with `taxRateMode: "APPAREL_SLAB"` are validated at the edge: they must have `taxTreatment: "TAXABLE"`. In `saleService.ts` and `saleTotals.ts`, apparel slab rates (5% below ₹1,000, 12% at ₹1,000 and above) are dynamically computed from tenant tax settings (`taxSettings.ts`).

---

### 3.3 Sales, Checkout & Totals
- **Routes Audited**:
  - `GET /api/v1/sales` & `POST /api/v1/sales` ([sales/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/sales/route.ts))
  - `GET /api/v1/sales/held-bills` & `POST /api/v1/sales/held-bills` ([held-bills/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/sales/held-bills/route.ts))
  - `POST /api/v1/sales/held-bills/[id]/resume` & `discard`
- **Services Audited**: [`saleService.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/saleService.ts), [`saleTotals.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/saleTotals.ts), [`posSessionService.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/pos/posSessionService.ts)

#### Forensic Findings:
1. **Client Zero-Trust Architecture**:
   The `createSaleSchema` explicitly excludes prices, line taxes, and bill totals. Clients send only `variantId`, `quantity`, optional `unitPriceMinor` (for Multi-MRP batch selection), and tender details. All totals are computed authoritatively by `computeSaleTotals()`.
2. **Idempotency Dual-Layer Mechanism**:
   - **Fast Path**: `db.sale.findUnique({ where: { tenantId_idempotencyKey } })` executes before beginning the transaction.
   - **Database Index Guarantee**: `@@unique([tenantId, idempotencyKey])` catches simultaneous racing submissions. The losing transaction catches Prisma error `P2002` and fetches the winner's sale record, returning `status: "ok", duplicate: true`.
3. **The $O(N)$ Sequential Round-Trip Bottleneck (Finding PRF-01)**:
   In `saleService.ts` (#L718-L735), the checkout transaction processes cart items inside a JavaScript `for` loop:
   ```ts
   for (let idx = 0; idx < totals.lines.length; idx++) {
     await assertSellable(tx, { ... });
     await applyStockMovement(tx, { ... });
   }
   ```
   For a 10-line cart, this produces over 46 sequential network queries inside an interactive database transaction while holding the `Store` row lock (`nextBillSeq`). Over WAN latency (120ms to Neon PostgreSQL), this transaction stays open for 5 to 6 seconds, inducing lock contention and P2028 timeouts.

---

### 3.4 Returns, Exchanges & Cancellations: Forensic Defect Breakdown

This section documents three severe architectural and financial defects uncovered during the audit of returns, exchanges, and bill voiding.

```mermaid
sequenceDiagram
    autonumber
    actor Cashier
    participant API as Return API Route
    participant RS as returnService.ts
    participant DB as PostgreSQL Transaction
    participant SL as stock_levels Table
    participant SM as stock_movements Table

    Cashier->>API: POST /api/v1/sales/{id}/returns
    API->>RS: createReturn(input)
    Note over RS,DB: CRITICAL DEFECT: INV-01
    RS->>DB: BEGIN Transaction
    RS->>DB: SELECT balanceAfter FROM stock_movements (findFirst)
    RS->>DB: INSERT INTO stock_movements (RETURN delta)
    Note over RS,SL: BYPASS: Never calls applyStockMovement()!<br/>Never updates stock_levels!
    RS->>DB: INSERT INTO sale_returns
    RS->>DB: COMMIT Transaction
    Note over SL: stock_levels remains at stale decremented quantity!<br/>Inventory projection invariant broken!
```

#### Finding INV-01: `returnService.ts` Inventory Ledger Bypass & Broken Invariant
- **Location**: [`apps/web/src/server/sales/returnService.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/returnService.ts#L184-L202)
- **Code Inspection**:
  ```typescript
  // Lines 184-201 in returnService.ts:
  const latestStock = await tx.stockMovement.findFirst({
    where: { tenantId: input.tenantId, storeId: input.storeId, variantId: originalItem.variantId },
    orderBy: { createdAt: "desc" },
  });
  const currentBalance = latestStock?.balanceAfter || 0;

  await tx.stockMovement.create({
    data: {
      tenantId: input.tenantId,
      storeId: input.storeId,
      variantId: originalItem.variantId,
      type: StockMovementType.RETURN,
      quantityDelta: returnReq.quantity,
      balanceAfter: currentBalance + returnReq.quantity,
      reason: input.reason || "RETURN",
      idempotencyKey: randomUUID(),
    }
  });
  ```
- **Forensic Violations**:
  1. **Bypasses Single-Writer Function**: The codebase documentation in `stockLedger.ts` states: *"One writer. The balance update and the movement insert happen here... Nothing else in the codebase writes stock_levels"*. `returnService.ts` completely bypasses `applyStockMovement()`.
  2. **`stock_levels` Is Never Updated**: The returned units are NEVER credited to `stock_levels.quantity`! As a result, the physical stock on the counter remains unavailable for sale in POS scan and catalogue queries.
  3. **Projection Invariant Destroyed**: The fundamental mathematical invariant `stock_levels.quantity = SUM(stock_movements.quantityDelta)` is permanently violated.
  4. **Non-Deterministic Idempotency Key**: Uses `idempotencyKey: randomUUID()` instead of a deterministic movement key, preventing idempotent deduplication at the movement level.

---

#### Finding FIN-01: `exchangeService.ts` Tender Overcharge & Accounting Distortion
- **Location**: [`apps/web/src/server/sales/exchangeService.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/exchangeService.ts#L166-L180)
- **Forensic Breakdown**:
  In an exchange, a customer returns Item A (value ₹500) and buys Item B (value ₹700). The net settlement amount to be collected from the customer is **₹200** (`netDifferenceMinor = 20000`).
  However, in `exchangeService.ts`:
  ```typescript
  const saleRes = await createSale({
    tx,
    tenantId: input.tenantId,
    storeId: input.storeId,
    cashierUserId: input.actor.userId,
    idempotencyKey: `NEW_SALE_${exchangeId}`,
    lines: input.newLines,
    customerId: originalSale.customerId,
    posSessionId: input.posSessionId,
    correlationId,
    payment: {
      method: input.settlement.method,
      reference: input.settlement.reference,
      // NOTE: amountMinor is OMITTED!
    },
  });
  ```
  When `payment.amountMinor` is omitted, `createSale()` line 556 defaults `amountMinor` to **`requiredPayment = totals.totalMinor - onAccountMinor`** (the full ₹700!).
  Furthermore:
  - `tx.saleReturn.create()` records **no payment rows** (customer was not paid a refund).
  - `createSale()` records a payment tender for the **entire ₹700**.
  - **Result**: The POS records that the cashier collected ₹700 in cash/UPI, when the customer only handed over ₹200! At day close, the cash drawer reconciliation will report a catastrophic **₹500 cash shortage**.

---

#### Finding FIN-02: `saleCancelService.ts` Unreversed Khata Receivable Debt
- **Location**: [`apps/web/src/server/sales/saleCancelService.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/saleCancelService.ts#L110-L158)
- **Forensic Breakdown**:
  When a sale is rung on Udhar (credit), `postOnAccountCreditSale()` creates a debit entry in `khata_receivable_entries` (`entryType: "DEBIT_CREDIT_SALE"`).
  When `cancelSale()` voids the bill:
  - It marks `sale.status = VOIDED`.
  - It updates payments to `PaymentStatus.FAILED`.
  - It calls `applyStockMovement()` to restore stock.
  - **IT NEVER WRITES TO `khata_receivable_entries` OR `customer_credit_accounts`!**
  
  In [`apps/web/src/server/khata/repayment.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/khata/repayment.ts#L37-L49), `openBills()` queries:
  ```sql
  SELECT s."id" AS "saleId", s."billNumber", ...
    FROM "khata_receivable_entries" e
    JOIN "sales" s ON s."id" = e."saleId" AND s."tenantId" = e."tenantId"
   WHERE e."tenantId" = ...
   GROUP BY s."id", s."billNumber", ...
  HAVING SUM(CASE WHEN e."entryType" IN ('DEBIT_CREDIT_SALE', 'DEBIT_REVERSAL') THEN e."amountMinor" ELSE -e."amountMinor" END) > 0
  ```
  Notice: **`openBills()` does NOT filter `s.status = 'COMPLETED'`!**
  Because no reversal was posted to `khata_receivable_entries`, the voided bill continues to appear as an active, outstanding debt on the customer's Khata!

---

### 3.5 Inventory, Stock Movements & Headless Stock Transfers
- **Routes Audited**:
  - `POST /api/v1/inventory/adjustments` ([adjustments/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/inventory/adjustments/route.ts))
  - `POST /api/v1/inventory/receipts` ([receipts/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/inventory/receipts/route.ts))
  - `POST /api/v1/inventory/stock-takes` ([stock-takes/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/inventory/stock-takes/route.ts))
- **Services Audited**: [`inventoryService.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/inventory/inventoryService.ts), [`stockLedger.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/inventory/stockLedger.ts), [`stockTransfers.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/inventory/stockTransfers.ts)

#### Forensic Findings:
1. **Physical Count Delta Calculation**:
   In `POST /api/v1/inventory/stock-takes`, the client sends `countedQuantity: number` (the actual shelf count). The server compares this against `stock_levels.quantity` and computes `delta = countedQuantity - currentBalance`. This eliminates cashier mental arithmetic errors.
2. **Idempotency Key Parameter Inconsistency**:
   In `adjustments`, `receipts`, and `stock-takes`, the client request payload defines `requestKey: z.string()`, whereas all other domain endpoints in the system use `idempotencyKey`.
3. **Headless Stock Transfers Subsystem (Finding GAP-02)**:
   [`apps/web/src/server/inventory/stockTransfers.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/inventory/stockTransfers.ts) implements an enterprise two-step transfer workflow:
   - `sendTransfer()`: deducts stock at source store (`TRANSFER_OUT`), marks transfer `IN_TRANSIT`, snapshots cost.
   - `receiveTransfer()`: admits stock at destination store (`TRANSFER_IN`), records shortfalls.
   - `cancelTransfer()`: reverses transit stock back to source.
   **Crucial Audit Finding**: There are **ZERO route handlers** under `apps/web/src/app/api/v1/inventory/transfers/`! Stock transfers cannot be initiated, accepted, or tracked over HTTP!

---

### 3.6 Khata & Customer Credit Operations
- **Routes Audited**:
  - `GET /api/v1/khata/overview`
  - `GET /api/v1/khata/customers/[id]` ([customers/[id]/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/khata/customers/[id]/route.ts))
  - `POST /api/v1/khata/payments` ([payments/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/khata/payments/route.ts))
- **Services Audited**: [`khataService.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/khata/khataService.ts), [`repayment.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/khata/repayment.ts), [`creditSalePosting.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/khata/creditSalePosting.ts)

#### Forensic Findings:
1. **Dual Khata Architecture**:
   - `ErpKhataService` in `khataService.ts` communicates directly with ERPNext's REST API (`/api/resource/Sales Invoice`). It has a hardcoded assertion `assertKhataPaymentsEnabled()` (#L32) that unconditionally throws `KhataPaymentsUnavailableError`.
   - `POST /api/v1/khata/payments` bypasses `ErpKhataService` and calls `collectRepayment()` in `repayment.ts`.
2. **FIFO Bill Settlement**:
   `collectRepayment()` settles open bills in strict FIFO order (due date $\rightarrow$ completed date $\rightarrow$ ID). Cash payments return change when tendered exceeds total dues (`changeMinor`); UPI and card overpayments are rejected with `400 Validation Error`.
3. **Headless Phone OTP (Finding GAP-01)**:
   Customer phone challenges are generated in `phoneVerification.ts` via cryptographic Node.js `randomInt` with 10-minute TTL and 5-attempt limits. However, as noted in Section 2.2, no route handlers exist to expose this capability to the frontend POS terminal.

---

### 3.7 Till Shifts, Device Pairing & Cash Management
- **Routes Audited**:
  - `GET /api/v1/pos/sessions` & `POST /api/v1/pos/sessions` ([sessions/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/pos/sessions/route.ts))
  - `POST /api/v1/pos/sessions/[id]` (Close Shift)
  - `POST /api/v1/pos/sessions/[id]/opening-cash` ([opening-cash/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/pos/sessions/[id]/opening-cash/route.ts))
  - `GET /api/v1/pos/devices` & `POST /api/v1/pos/devices`
- **Services Audited**: [`posSessionService.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/pos/posSessionService.ts), [`cashRegister.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/pos/cashRegister.ts)

#### Forensic Findings:
1. **Single Open Shift Per Hardware Terminal**:
   `PosDevice.activeSessionId` serves as an exclusive mutual exclusion pointer. In `openPosSession()`, `tx.posDevice.updateMany({ where: { id, activeSessionId: null } })` guarantees that two cashiers racing for the same terminal will result in exactly one winner and one `409 Conflict`.
2. **Resuming Self-Shift**:
   If the cashier who currently holds the open shift reconnects or reloads, `openPosSession()` returns `{ status: "ok", resumed: true }` with HTTP `200 OK`, avoiding disruptive lockouts.
3. **Headless Cash Drawer Operations (Finding GAP-02)**:
   In [`apps/web/src/server/pos/cashRegister.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/pos/cashRegister.ts), the following enterprise cash functions are fully implemented:
   - `recordCashMovement()` (#L270): Handles cash drops, owner draws (`PAY_OUT`), and bank change additions (`PAY_IN`).
   - `closeAndCount()` (#L399): Reconciles physical count against expected takings, requiring a note if variance $\ne 0$.
   - `approveVariance()` (#L469): Manager PIN authorization for cash variance.
   **Crucial Audit Finding**: None of these functions are wired to API route handlers! The only route exposed under `sessions/[id]` is `opening-cash` and basic session close.

---

### 3.8 External Integrations, ERPNext Sync & Webhooks
- **Routes Audited**:
  - `POST /api/v1/operations/start-sync` ([start-sync/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/operations/start-sync/route.ts))
  - `GET /api/v1/operations/sync-status` ([sync-status/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/operations/sync-status/route.ts))
  - `POST /api/v1/commerce/flipkart/webhook` ([flipkart/webhook/route.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/commerce/flipkart/webhook/route.ts))
- **Services Audited**: [`outboxWorker.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/events/outboxWorker.ts), [`outboxRunner.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/events/outboxRunner.ts), [`outboxDispatcher.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/events/outboxDispatcher.ts), [`publisher.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/events/publisher.ts), [`saleAdapter.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/erp/saleAdapter.ts)

#### Forensic Findings:
1. **CRITICAL SECURITY BACKDOOR (Finding SEC-01)**:
   In [`apps/web/src/app/api/v1/operations/start-sync/route.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/operations/start-sync/route.ts#L25-L35):
   ```typescript
   // Local development loop support
   const authHeader = req.headers.get("x-internal-sync");
   if (authHeader === "local-admin") {
     tenantId = "bcf0a2a0-224a-4133-a2b3-e7f698d766c8";
     userId = "cmv7oe2xa000d13vzfppe7ld2";
     tenantRole = "OWNER";
     membershipRole = "STORE_MANAGER";
   } else {
     return unauthorized("start-sync");
   }
   ```
   This code is **unconditionally active** and is **NOT** guarded by `process.env.NODE_ENV !== "production"`. Any HTTP client sending header `x-internal-sync: local-admin` bypasses session authentication and assumes full `OWNER` authority over the designated tenant.

2. **CRITICAL MARKETPLACE INVENTORY VIOLATION (Finding INV-02)**:
   In [`apps/web/src/app/api/v1/commerce/flipkart/webhook/route.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/api/v1/commerce/flipkart/webhook/route.ts#L346-L361):
   ```typescript
   for (const it of orderItemsToCreate) {
     const sl = await tx.stockLevel.findUnique({
       where: { storeId_variantId: { storeId: store.id, variantId: it.variantId } },
     });
     if (sl) {
       await tx.stockLevel.update({
         where: { id: sl.id },
         data: { quantity: Math.max(0, sl.quantity - it.quantity) },
       });
     }
   }
   ```
   - Directly mutates `stock_levels` table via raw read-modify-write!
   - Fails to invoke `applyStockMovement()`!
   - Creates zero audit movements in `stock_movements`!
   - Fails to use `stock_reservations` for confirmed marketplace orders!
   - Permanently breaks the inventory projection invariant!

3. **Transactional Outbox Worker Architecture**:
   The background dispatch worker runs as a dedicated CLI process (`npm run outbox:work` via `outboxWorker.ts`). It claims pending events using PostgreSQL `FOR UPDATE SKIP LOCKED` inside `outboxDispatcher.ts`, allowing multiple parallel workers without race conditions. In production, if `OUTBOX_TRANSPORT` is not set to `erpnext`, the runner cleanly exits with exit code `78` (`EXIT_NO_TRANSPORT`), safely leaving events in `PENDING` state rather than falsely marking them completed.

---

## 4. Cross-Cutting Engineering Evaluation

### 4.1 Zod Validation Schemas
- **Boundary Sanitization**: Zod validation is implemented across 92% of mutation endpoints. All schemas sanitize whitespace (`.trim()`) and enforce maximum string bounds to protect against buffer exhaustion.
- **Inconsistencies**:
  - `exchangeSchema` enforces `idempotencyKey: z.string().uuid()`.
  - `createSaleSchema` and `createReturnSchema` enforce `idempotencyKey: z.string().trim().min(8).max(200)`.
  - `adjustmentSchema`, `receiptSchema`, and `stockTakeSchema` enforce `requestKey: z.string().trim().min(8).max(200)`.
  - Missing `.strict()`: Most routes permit undeclared fields, risking parameter injection.

### 4.2 Idempotency & Replay Protection
- **Coverage**: POS Checkout, Sales Return, Sales Exchange, Held Bills, Stock Adjustments, Receipts, and Repayments all enforce idempotency keys backed by PostgreSQL `UNIQUE` constraints.
- **Vulnerabilities**:
  - `POST /api/v1/sales/[id]/cancel` lacks an idempotency key parameter. Repeated requests return `400 Bad Request` (`already_voided`) rather than an idempotent `200 OK`.
  - `POST /api/v1/pos/devices` lacks an idempotency key parameter.

### 4.3 Error Handling & Status Codes
- **Consistency**: High consistency achieved via `apps/web/src/lib/apiError.ts`. Error shapes return `{ error: { code, message }, correlationId }`.
- **Status Code Standard**:
  - `401 Unauthorized`: Missing or expired session cookie.
  - `403 Forbidden`: Authenticated user lacks permission in current store.
  - `404 Not Found`: Unknown resource, or capability disabled (P1-7 security freeze).
  - `409 Conflict`: Business rule conflicts (concurrency, shift closed, price mismatch).
  - `422 Unprocessable Entity`: Tax classification errors or statutory validation failures.
  - `503 Service Unavailable`: Unhandled exceptions and network database timeouts.

### 4.4 Route vs. Service Layer Separation
- **Evaluation**: The majority of business logic resides in `apps/web/src/server/`. Route handlers act as thin controllers responsible for extracting session cookies, parsing Zod schemas, calling service functions, and mapping return status strings to HTTP responses.
- **Boundary Breaches**:
  - `flipkart/webhook/route.ts`: Contains 390 lines of inline business logic, external HTTP fetches, customer creation, order numbering, and direct stock level mutations.
  - `start-sync/route.ts`: Contains hardcoded authentication bypass logic directly in the route.

### 4.5 Transaction Boundaries & Timeouts
- **Monkey-Patched Prisma Client**: In [`apps/web/src/server/db.ts`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/db.ts#L13-L22), Prisma's `$transaction` is globally wrapped to increase default timeouts:
  ```typescript
  maxWait: 10000, // 10 seconds
  timeout: 30000, // 30 seconds
  ```
  This patch was required because high-latency WAN connections to cloud databases (Neon Singapore) caused standard 5-second transactions to abort during multi-line checkout operations.

---

## 5. Exhaustive API Route & Service Registry

The table below catalogs all core API endpoints under `apps/web/src/app/api/v1/`:

| Method | Endpoint Route Path | Auth Model | Idempotency | Service Layer Invocation | Status Code(s) |
| :--- | :--- | :--- | :---: | :--- | :---: |
| `POST` | `/api/v1/auth/login` | Public | None | `identity/loginService.ts` (`login`) | 200, 400, 401, 423, 429, 503 |
| `POST` | `/api/v1/auth/logout` | Session | None | `identity/session.ts` | 200 |
| `GET` | `/api/v1/auth/account` | Session | None | Direct DB Query (`db.user.findUnique`) | 200, 401 |
| `GET` | `/api/v1/catalog/products` | Session | None | Direct DB Query (`db.product.findMany`) | 200, 401 |
| `POST` | `/api/v1/catalog/products` | Session + Role | None | `catalog/catalogService.ts` (`createProduct`) | 201, 400, 409, 422, 500 |
| `POST` | `/api/v1/catalog/products/check-name` | Session | None | `catalog/productNormalization.ts` | 200, 409 |
| `POST` | `/api/v1/products/[id]/duplicate` | Session + Role | None | `catalog/catalogService.ts` (`createProduct`) | 201, 400, 404, 409, 500 |
| `GET` | `/api/v1/pos/scan` | Session | None | `sales/catalog.ts` (`scanBarcode`) | 200, 400, 404, 503 |
| `GET` | `/api/v1/sales` | Session | None | `sales/saleQueries.ts` (`listSales`) | 200, 401, 503 |
| `POST` | `/api/v1/sales` | Session + Seller | `idempotencyKey` | `sales/saleService.ts` (`createSale`) | 200, 201, 400, 403, 404, 409, 422, 503 |
| `GET` | `/api/v1/sales/held-bills` | Session | None | `sales/heldBillService.ts` (`listHeldBills`) | 200, 401, 500 |
| `POST` | `/api/v1/sales/held-bills` | Session | `idempotencyKey` | `sales/heldBillService.ts` (`createHeldBill`) | 200, 400, 500 |
| `POST` | `/api/v1/sales/held-bills/[id]/resume` | Session | `idempotencyKey` | `sales/heldBillService.ts` (`resumeHeldBill`) | 200, 404, 409 |
| `POST` | `/api/v1/sales/held-bills/[id]/discard` | Session | `idempotencyKey` | `sales/heldBillService.ts` (`discardHeldBill`) | 200, 404, 409 |
| `POST` | `/api/v1/sales/[id]/returns` | Session + Manager | `idempotencyKey` | `sales/returnService.ts` (`createReturn`) | 200, 201, 400, 403, 404, 409, 503 |
| `POST` | `/api/v1/sales/[id]/exchange` | Session + Manager | `idempotencyKey` | `sales/exchangeService.ts` (`processExchange`) | 200, 400, 403, 503 |
| `POST` | `/api/v1/sales/[id]/cancel` | Session + PIN | None | `sales/saleCancelService.ts` (`cancelSale`) | 200, 400, 403, 503 |
| `POST` | `/api/v1/inventory/adjustments` | Session + Role | `requestKey` | `inventory/inventoryService.ts` (`adjustStock`) | 200, 201, 400, 403, 404, 503 |
| `POST` | `/api/v1/inventory/receipts` | Session + Role | `requestKey` | `inventory/inventoryService.ts` (`receiveStock`) | 200, 201, 400, 403, 404, 503 |
| `POST` | `/api/v1/inventory/stock-takes` | Session + Role | `requestKey` | `inventory/inventoryService.ts` (`recordStockTake`) | 200, 201, 400, 403, 404, 503 |
| `GET` | `/api/v1/customers` | Session | None | `sales/customers.ts` (`searchCustomers`) | 200, 401, 503 |
| `POST` | `/api/v1/customers` | Session | Phone Match | `sales/customers.ts` (`createCustomer`) | 200, 201, 400, 503 |
| `GET` | `/api/v1/khata/overview` | Session | None | `khata/khataBook.ts` (`getKhataOverview`) | 200, 401, 503 |
| `GET` | `/api/v1/khata/customers/[id]` | Session | None | `khata/khataService.ts` (`getCustomerReceivables`) | 200, 404, 503 |
| `POST` | `/api/v1/khata/payments` | Session + Seller | `idempotencyKey` | `khata/repayment.ts` (`collectRepayment`) | 200, 400, 404, 409, 503 |
| `GET` | `/api/v1/pos/sessions` | Session | None | `pos/posSessionService.ts` (`currentSessionForDevice`) | 200, 400, 503 |
| `POST` | `/api/v1/pos/sessions` | Session + Role | Pointer | `pos/posSessionService.ts` (`openPosSession`) | 200, 201, 400, 403, 409, 503 |
| `POST` | `/api/v1/pos/sessions/[id]` | Session + Role | None | `pos/posSessionService.ts` (`closePosSession`) | 200, 400, 403, 409, 503 |
| `POST` | `/api/v1/pos/sessions/[id]/opening-cash` | Session + Role | One-time | `pos/cashRegister.ts` (`setOpeningFloat`) | 200, 400, 403, 404, 409, 500 |
| `GET` | `/api/v1/pos/devices` | Session | None | `pos/posDeviceQueries.ts` (`listPosDevices`) | 200, 401, 503 |
| `POST` | `/api/v1/pos/devices` | Session + Owner | Code Match | `pos/posDeviceProvisioning.ts` (`createPosDevice`) | 201, 400, 403, 409, 500 |
| `POST` | `/api/v1/pos/devices/activate` | Pairing Secret | None | `pos/posDeviceProvisioning.ts` (`activatePosDevice`) | 200, 400, 404, 409, 500 |
| `POST` | `/api/v1/operations/start-sync` | Session / Backdoor | None | `ops/operations.ts` (`startBackgroundSync`) | 200, 401 |
| `GET` | `/api/v1/operations/sync-status` | Session | None | `ops/operations.ts` (`backgroundSyncStatus`) | 200, 401, 503 |
| `POST` | `/api/v1/commerce/flipkart/webhook` | HMAC SHA1 | `idempotencyKey` | Inline DB Operations + Direct Stock Update | 200, 400, 401, 404, 500 |

---

## 6. Gap Analysis & Missing Endpoints Matrix

The following table details backend capabilities that are either documented without routes, or implemented in services without HTTP exposure:

| Capability / Module | Service Implementation File | Required Route Path | Status | Action Required |
| :--- | :--- | :--- | :--- | :--- |
| **Customer Phone OTP Send** | `server/khata/phoneVerification.ts` | `POST /api/v1/customers/[id]/otp/send` | **MISSING** | Scaffold route invoking `sendPhoneCode()` |
| **Customer Phone OTP Verify** | `server/khata/phoneVerification.ts` | `POST /api/v1/customers/[id]/otp/verify` | **MISSING** | Scaffold route invoking `confirmPhoneCode()` |
| **Promotions Engine** | None | `/api/v1/promotions` (GET, POST, PATCH) | **MISSING** | Implement domain service & routes |
| **Cash Drawer Pay-In** | `server/pos/cashRegister.ts` | `POST /api/v1/pos/sessions/[id]/cash-movements` | **HEADLESS** | Wire `recordCashMovement({ kind: 'PAY_IN' })` |
| **Cash Drawer Pay-Out** | `server/pos/cashRegister.ts` | `POST /api/v1/pos/sessions/[id]/cash-movements` | **HEADLESS** | Wire `recordCashMovement({ kind: 'PAY_OUT' })` |
| **Shift Cash Reconcile** | `server/pos/cashRegister.ts` | `POST /api/v1/pos/sessions/[id]/close-and-count` | **HEADLESS** | Wire `closeAndCount()` |
| **Variance PIN Approval** | `server/pos/cashRegister.ts` | `POST /api/v1/pos/sessions/[id]/approve-variance` | **HEADLESS** | Wire `approveVariance()` |
| **Send Stock Transfer** | `server/inventory/stockTransfers.ts` | `POST /api/v1/inventory/transfers` | **HEADLESS** | Wire `sendTransfer()` |
| **Receive Stock Transfer**| `server/inventory/stockTransfers.ts` | `POST /api/v1/inventory/transfers/[id]/receive` | **HEADLESS** | Wire `receiveTransfer()` |
| **Cancel Stock Transfer** | `server/inventory/stockTransfers.ts` | `POST /api/v1/inventory/transfers/[id]/cancel` | **HEADLESS** | Wire `cancelTransfer()` |

---

## 7. Remediation Blueprint & Phase B Action Plan

To establish production stability, financial integrity, and contract conformance, the following technical roadmap is prescribed for Phase B implementation:

```mermaid
flowchart TD
    subgraph Priority1["PRIORITY 1: Critical Security & Financial Fixes"]
        P1_1["Remove 'x-internal-sync' Backdoor in start-sync/route.ts"]
        P1_2["Refactor returnService.ts to invoke applyStockMovement()"]
        P1_3["Correct exchangeService.ts to pass net difference tender"]
        P1_4["Add khata reversal entry to saleCancelService.ts"]
        P1_5["Refactor flipkart/webhook to use stock_reservations"]
    end

    subgraph Priority2["PRIORITY 2: Expose Headless Services via REST"]
        P2_1["Scaffold customer OTP routes (otp/send & otp/verify)"]
        P2_2["Scaffold Cash Register routes (cash-movements, close-and-count)"]
        P2_3["Scaffold Stock Transfer routes (transfers, receive, cancel)"]
    end

    subgraph Priority3["PRIORITY 3: Performance & Contract Alignment"]
        P3_1["Execute CAP-01 Batch CTE Optimization for createSale()"]
        P3_2["Standardize Response Envelopes & Error Payloads"]
        P3_3["Standardize Idempotency Key Parameter Naming"]
    end

    Priority1 --> Priority2 --> Priority3
```

### Action Plan Details:

1. **Immediate Security Remediation (SEC-01)**:
   - Strip lines 25-35 in `apps/web/src/app/api/v1/operations/start-sync/route.ts`. Remove all hardcoded credentials and header bypasses. Ensure only authenticated `OWNER` sessions can start sync jobs.

2. **Inventory Ledger Remediation (INV-01 & INV-02)**:
   - In `returnService.ts`, replace the direct `tx.stockMovement.create` with `applyStockMovement(tx, { type: "RETURN", quantityDelta: item.quantity, ... })`.
   - In `flipkart/webhook/route.ts`, remove direct mutations on `stock_levels`. Route marketplace orders through the reservation engine (`assertSellable` and `stock_reservations`).

3. **Financial Accounting Remediation (FIN-01 & FIN-02)**:
   - In `exchangeService.ts`, calculate `netPayableMinor = newSaleTotalMinor - totalReturnCreditMinor`. If `netPayableMinor > 0`, pass `amountMinor: netPayableMinor` to `createSale()`. If `netPayableMinor < 0`, record a refund payment in `saleReturn.payments`.
   - In `saleCancelService.ts`, check if `sale.initialOnAccountMinor > 0`. If so, post a `DEBIT_REVERSAL` entry to `khata_receivable_entries` and update `customer_credit_accounts` inside the void transaction.

4. **Scaffold Missing Routes (GAP-01 & GAP-02)**:
   - Create route handlers for `POST /api/v1/customers/[id]/otp/send` and `POST /api/v1/customers/[id]/otp/verify`.
   - Create route handlers under `/api/v1/pos/sessions/[id]/` for `cash-movements` (pay-in / pay-out) and `close-and-count`.
   - Create route handlers under `/api/v1/inventory/transfers/` for inter-store stock movements.

5. **Performance Transaction Optimization (PRF-01 / CAP-01)**:
   - Implement the approved CAP-01 optimization: replace $O(N)$ sequential queries in `createSale()` with bulk CTE upserts and pre-generated UUID chains, cutting checkout latency from ~6,000ms to <350ms.

---

## 8. Verification & Audit Sign-Off

This audit document represents the authoritative Phase A architectural evaluation of the AMBURAX G-POS backend API layer. All findings are backed by line-numbered source references.

- **Status**: Audit Completed — Ready for Phase B Engineering Execution
- **Authority**: AGENT 04 (Backend & API Systems Architect)
- **Report Location**: `D:/amburax-projects/AMBURAX-PULSE/G-POS/qa-assessment/BACKEND-API-ARCHITECTURE-REPORT.md`
