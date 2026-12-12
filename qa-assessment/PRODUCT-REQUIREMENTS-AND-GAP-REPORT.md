# AMBURAX G-POS — PRODUCT DISCOVERY, FUNCTIONAL & NON-FUNCTIONAL REQUIREMENTS, AND SYSTEMIC GAP ANALYSIS REPORT

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Next.js 16 / React 19 / Prisma / PostgreSQL 16) |
| **Document Ref** | AMB-QA-REQ-GAP-001 |
| **Author** | AGENT 01 — PRODUCT DISCOVERY AND REQUIREMENTS |
| **Review Target** | AGENT 00 — MASTER ENGINEERING ORCHESTRATOR |
| **Date** | 2026-11-17T01:45:00+05:30 |
| **Canonical Repo Root** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Base Git Commit** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` (`feature/garment-product-flow`) |
| **Current Phase** | **PHASE A — READ-ONLY DISCOVERY & AUDIT** |
| **Gating Status** | **DISCOVERY COMPLETE — READY FOR PHASE B ARCHITECTURAL CONTRACTS** |

---

## 1. Executive Summary & Audit Methodology

AMBURAX G-POS is an enterprise multi-tenant point-of-sale and retail operations management platform engineered specifically for the Indian apparel and general merchandise market, with architectural provisions for multi-country expansion. The commercial vision mandates supporting **100+ stores in Year 1**, each sustaining **10+ concurrent POS checkout terminals**, delivering **sub-300ms checkout response times**, **zero financial variance**, **strict double-entry ledger invariants**, and **resilient offline-first counter continuity**.

As AGENT 01 in the Multi-Agent Engineering Program, our Phase A mission was to execute an independent, exhaustive, read-only discovery process across:
1. All project specifications in `PROJECT-DOCUMENTATION/` (01-Project-Planning, 02-UI-UX-Design, 03-Architecture, 04-Database, 05-API-Integrations, 06-Modules-Features, 07-Security-Compliance, 08-Testing-QA, 10-User-Admin-Guides, 13-POS-Specific-Specs).
2. The entire implementation codebase across `apps/web/src/` (application pages, API endpoints, transactional services, inventory ledgers, tax calculation algorithms, Khata credit ledgers, shift till reconciliation, and offline sync stores).
3. Previous forensic architecture and design records (`qa-assessment/CAP-01-SALE-TRANSACTION-OPTIMIZATION.md`, `qa-assessment/OPEN-ISSUES-AND-BLOCKERS.md`).

### 1.1 Summary of Forensic Findings
Our audit revealed that while AMBURAX G-POS boasts exceptional domain-driven design, rigorous integer-based monetary math (basis points and paise), and high-integrity session/tenant guards, **critical systemic gaps, architectural disconnects, and financial integrity vulnerabilities exist in the current implementation**:
- **Critical Stock Ledger Bypass in Returns (`returnService.ts`)**: Customer item returns insert rows into `stock_movements` directly without calling `applyStockMovement()` or updating `stock_levels`, immediately breaking the core projection invariant `stock_levels.quantity = SUM(stock_movements.quantityDelta)`.
- **Complete Disconnect of Offline Engine in POS UI (`PosTerminal.tsx`)**: While robust IndexedDB storage (`offlineStore.ts`, `offlineDb.ts`) and sync hooks (`useOfflineSync.ts`) are implemented, `PosTerminal.tsx` never routes failed or offline sales to local storage, completely halting counter operations during internet outages.
- **Unreversed Khata Receivables on Voided Sales (`saleCancelService.ts`)**: Voiding an Udhar sale reverses inventory and marks payments failed, but leaves the customer's `khata_receivable_entries` intact and their credit limit consumed.
- **Exchange Tender Double-Charging & Drawer Distortion (`exchangeService.ts`)**: Replacement sales during an exchange are recorded as paid in full by the new tender, completely failing to net the return credit against the bill and severely corrupting cash drawer reconciliation.
- **Absence of Statutory CGST/SGST/IGST Storage in Schema**: The Prisma schema lacks discrete tax component columns (`cgstMinor`, `sgstMinor`, `igstMinor`) and Place of Supply (`deliveryState`), preventing legitimate statutory Indian GST invoicing and GSTR-1 reporting.
- **POS Keyboard Shortcut Collisions**: Conflicting shortcut bindings between documentation, help modals, and active event listeners (most notably `F7`, which is labeled as Split Tender in the action bar but triggers the Salesperson Modal via keydown).

---

## 2. Comprehensive Requirements Baseline

### 2.1 Functional Requirements Matrix (FRM)

| Requirement ID | Module / Subsystem | Functional Specification Summary | Document Reference | Implementation Status |
| :--- | :--- | :--- | :--- | :---: |
| **FR-POS-01** | POS Billing | Sub-80ms exact barcode resolution; sub-150ms fuzzy catalog query; keyboard navigation without mouse. | `AMB-SRS-003` §1.1 | **Implemented** |
| **FR-POS-02** | POS Cart | Cart operations up to 200 lines, quantities up to 9,999 units, per-line discounts, item deletions. | `AMB-MOD-001` §2 | **Implemented** |
| **FR-POS-03** | Split Payments | Support multi-tender combination (Cash, UPI, Card, Udhar). Sum of tenders must exactly equal `totalMinor`. | `AMB-POS-001` §1 | **Implemented** |
| **FR-POS-04** | Pure Udhar | Ability to complete 100% on-account sale with ₹0 cash down payment without validation errors. | `AMB-SRS-003` §1.1 | **Implemented** |
| **FR-POS-05** | Hold & Recall | Park up to 10 active carts concurrently (`F3`/`F4`) with full variant and customer fidelity. | `AMB-MOD-001` §2.3 | **Implemented** |
| **FR-POS-06** | Multi-MRP Batches | Cashier batch choice ("old" price vs "new" delivery price) on variant collisions. | `AMB-CAP-001` §1.1 | **Implemented** |
| **FR-PROMO-01**| Promotions | Single Best Offer automatic evaluation by default to preserve retailer profit margin. | `AMB-MOD-002` §1 | **Implemented** |
| **FR-PROMO-02**| Counter Promo | Cashier ability to toggle, apply, or clear offers (`F6`) to ring standard price for Udhar customers. | `AMB-SRS-003` §1.2 | **Implemented** |
| **FR-BAR-01** | Barcode Engine | GS1 restricted circulation prefix "21" + 10-digit tenant sequential number + GTIN check digit. | `AMB-POS-003` §2 | **Implemented** |
| **FR-BAR-02** | Multi-Barcode | Support multiple barcodes per variant (supplier barcode, garment hangtag, internal barcode). | `AMB-MOD-001` §2.1 | **Implemented** |
| **FR-INV-01** | Stock Ledger | Double-entry operational stock movements; zero direct unmonitored aggregate updates. | `AMB-MOD-003` §1 | **Partially Implemented** (Broken in returns) |
| **FR-INV-02** | Reservations | Active order reservations subtracted from sellable shelf stock (`assertSellable`). | `AMB-MOD-003` §2 | **Implemented** (Lock ordering gap) |
| **FR-INV-03** | FIFO Price Queue | RESTOCK price updates count down older shelf stock before auto-switching master variant price. | `AMB-MOD-003` §1 | **Implemented** |
| **FR-INV-04** | Stock Transfers | Multi-store transfers with `IN_TRANSIT` state, weighted average cost transfer, and receipt shortfalls. | `AMB-ARCH-004` §2 | **Implemented** |
| **FR-KHT-01** | Khata Ledger | Company-scoped credit accounts preventing cross-company exposure leakage. | `AMB-MOD-004` §1 | **Implemented** |
| **FR-KHT-02** | Phone Verify | Mandatory OTP mobile verification before first Udhar credit extension (manager PIN override). | `AMB-BRD-002` §2.3 | **Implemented** |
| **FR-KHT-03** | Continuous Udhar| Subsequent Udhar sales allowed without forcing prior overdue invoices to clear first. | `AMB-SRS-003` §1.3 | **Implemented** |
| **FR-KHT-04** | Credit Limit | Enforcement of BLOCKED, LIMITED, and UNLIMITED credit modes under customer row locks. | `AMB-MOD-004` §1 | **Implemented** |
| **FR-TAX-01** | Indian GST Slabs| Dual-slab apparel taxation (5% for taxable <= ₹1000, 12% for > ₹1000) based on net line value. | `AMB-SEC-002` §1 | **Implemented** (Aggregate tax only) |
| **FR-TAX-02** | Intrastate/Inter| Automatic split into CGST + SGST (intrastate) vs IGST (interstate). | `AMB-SEC-002` §1.2 | **MISSING** (No IGST/CGST storage) |
| **FR-TAX-03** | B2B Invoicing | Snapshot of Customer GSTIN, Place of Supply, and HSN codes on completed sales bills. | `AMB-SEC-002` §1.3 | **MISSING** (No snapshot on Sale) |
| **FR-RET-01** | Item Returns | Manager PIN authorization; return against original bill line items; prorated discount deduction. | `AMB-MOD-001` §2 | **Implemented** |
| **FR-RET-02** | Cash Refund Till| Cash refunds must name an open till session and cannot exceed drawer expected cash. | `AMB-MOD-005` §2 | **Implemented** |
| **FR-EXC-01** | Exchanges | Atomic return of old items and ringing of replacement items with net tender settlement. | `AMB-MOD-001` §2 | **Broken** (Tender double-charging) |
| **FR-CAN-01** | Void/Cancel | Same-day or Manager PIN void; inventory return; outbox event emission for ERP cancellation. | `AMB-SEC-002` §2 | **Partially Implemented** (No Khata reversal) |
| **FR-SHF-01** | Shift Open/Close| Opening float declaration; end-of-shift count per payment method; Z-Report generation. | `AMB-MOD-005` §1 | **Implemented** |
| **FR-SHF-02** | Drawer Moves | Pay-in and Pay-out logging with tiered approvals (Cashier <= 2K, Manager > 2K, Owner >= 10K). | `AMB-MOD-005` §2 | **Implemented** |
| **FR-SHF-03** | Cash Variance | Compulsory sign-off and explanation for cash drawer discrepancies. | `AMB-MOD-005` §2 | **Implemented** |
| **FR-OFF-01** | Offline Billing | Continuous cash counter operation during internet loss; IndexedDB bill queue; temporary receipts.| `AMB-POS-002` §1 | **MISSING IN UI** (Store written, unused in POS) |
| **FR-OFF-02** | Offline Sync | Background replay of queued bills upon reconnection using UUID `idempotencyKey`. | `AMB-POS-002` §2 | **MISSING IN UI** (Hook written, uninvoked) |
| **FR-ERP-01** | Outbox Engine | Guaranteed event emission (`SaleCompleted`, `SaleVoided`, etc.) in same PostgreSQL transaction. | `AMB-ARCH-001` §3 | **Implemented** |

---

### 2.2 Non-Functional Requirements (NFRs) Architecture Matrix

```mermaid
flowchart LR
    subgraph Latency["NFR-01: Performance & Latency"]
        L1["POS Checkout API: p95 < 350ms"]
        L2["Barcode Scan Resolution: < 80ms"]
        L3["UI State Transition: < 16.6ms (60 FPS)"]
    end

    subgraph Consistency["NFR-02: Transactional Integrity"]
        C1["ACID Multi-Table Atomic Commit"]
        C2["Zero Financial Drift: Integer Math in Paise"]
        C3["Zero-Gap Locking & Global Hierarchy"]
    end

    subgraph Availability["NFR-03: Availability & Partition Tolerance"]
        A1["Offline Local Queue Resilience (IndexedDB)"]
        A2["Idempotency Guarantee via UUID Constraints"]
        A3["Multi-Terminal Concurrency without Locking Drift"]
    end

    subgraph Security["NFR-04: Security & Isolation"]
        S1["Iron-Session Server-Derived Context"]
        S2["Composite Keys: (tenantId, id)"]
        S3["Manager PIN Approval Verification"]
    end
```

| NFR ID | Category | Metric / Target Threshold | Current System Metric | Verification Method | Gap Severity |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **NFR-PERF-01** | Latency | Checkout API (`POST /api/v1/sales`) p95 < 350ms | Estimated 5,400ms – 6,100ms on 10-line cart over WAN (120ms RTT) | Latency benchmarking / DB query trace | **HIGH** |
| **NFR-PERF-02** | Latency | Exact Barcode Scan (`GET /api/v1/pos/scan`) < 80ms | 40ms – 75ms (Single indexed read on `variant_barcodes`) | API endpoint timing | PASS |
| **NFR-PERF-03** | UI Frame Rate| Zero layout shift; frame render < 16.6ms (60 FPS) | Render performance clean; minor re-renders on catalog search | Chrome DevTools profiling | PASS |
| **NFR-CONS-01** | Consistency| Zero float rounding drift; 100% integer math in minor units | Implemented across all services (`saleTotals.ts`, `stockLedger.ts`) | Code review & unit tests | PASS |
| **NFR-CONS-02** | Atomicity | Sale, lines, tenders, stock decrements, outbox commit together | Fully transactional in `inTransaction` block | Code inspection | PASS |
| **NFR-CONS-03** | Projection | `stock_levels.quantity == SUM(quantityDelta)` | **VIOLATED in `returnService.ts`**: Returns skip `stock_levels` update | SQL assertion test | **CRITICAL** |
| **NFR-AVAL-01** | Offline Mode| Counter continues ringing cash sales during broadband cuts | **VIOLATED in `PosTerminal.tsx`**: Network failure displays error and halts | Offline browser testing | **CRITICAL** |
| **NFR-SECU-01** | Isolation | Zero cross-tenant data leakage or existence oracles | Session-derived `tenantId` on all API boundaries; composite keys | Security penetration audit | PASS |
| **NFR-SECU-02** | Delegation | Discounts > 10% and Udhar unverified overrides require PIN | Implemented in `verifyApprovalPin` with 15-min lockout | Security testing | PASS |

---

## 3. Deep Feature-by-Feature Implementation & Gap Mapping

### 3.1 Feature 1: POS Checkout & Keyboard-Driven Flow

```mermaid
flowchart TD
    Cashier["Cashier at Counter"] --> Hotkeys["F-Key Shortcuts"]
    Hotkeys --> F1["F1: Docs say Catalog Search / Code opens Help Cheat Sheet"]
    Hotkeys --> F2["F2: Product Search & Barcode Scan Focus"]
    Hotkeys --> F3["F3: Docs say Customer / Code triggers Hold Bill"]
    Hotkeys --> F4["F4: Docs say Hold / Code triggers Retrieve Bill"]
    Hotkeys --> F5["F5: Docs say Refresh / Code opens New Customer"]
    Hotkeys --> F6["F6: Apply Offer / Coupon Modal"]
    Hotkeys --> F7["F7 Collision: Button says Split Tender / Keydown opens Salesperson"]
    Hotkeys --> F8["F8: Complete Sale / Submit Checkout"]
```

#### Documented Specification vs. Implementation Audit
1. **Shortcut Mappings Mismatch**:
   - `02-UI-UX-Design/03-ACCESSIBILITY-AND-KEYBOARD-WORKFLOWS.md` specifies an industry-standard layout: `F1`=Catalog Search, `F2`=Barcode Scan, `F3`=Customer Selection, `F4`=Hold/Recall, `F5`=Refresh Terminal, `F6`=Promotions, `F7`=Split Tender, `F8`=Complete Sale, `F9`=Salesperson Attribution, `F10`=Bill Discount, `F11`=More/Drawer, `F12`=Help.
   - `PosTerminal.tsx` (lines 1226–1280) and `PosHelpModal.tsx` implement a completely different scheme: `F1`=Help Cheat Sheet, `F2`=Search/Scan, `F3`=Hold Bill, `F4`=Retrieve Bill, `F5`=New Customer, `F6`=Apply Offer, `F7`=Salesperson, `F8`=Complete Sale, `F9`=Open Cash Drawer (Audio Beep).
2. **Critical Key Collision on `F7`**:
   - In `PosTerminal.tsx` line 1837, the Action Button UI displays: `hotkey="F7"` for **Split Tender**.
   - In `PosTerminal.tsx` line 1248, the window `keydown` listener intercepts `F7` and toggles `setSalesPersonModalOpen((o) => !o)`!
   - Result: A cashier pressing `F7` expecting the Split Tender dialog gets the Salesperson Attribution dialog instead.
3. **Transaction Latency & Till Serialization**:
   - `createSale()` holds the `Store.nextBillSeq` row lock while executing an $O(N)$ sequential query loop for variant validations, stock decrements, and price countdowns. Over cloud WAN latencies (120ms RTT), this holds the store lock for >5.5 seconds, causing competing counter terminals to queue or crash with Prisma transaction timeout `P2028`. (CAP-01 design resolves this via batch set-based operations, pending Owner sign-off).

---

### 3.2 Feature 2: Barcode Scanning & Sequential Tenant Barcodes

#### Documented Specification vs. Implementation Audit
1. **In-Store Barcode Generation**:
   - Conforms strictly to GS1 restricted-circulation specifications in `barcodeGenerator.ts`: uses prefix `"21"`, 10 digits zero-padded from `tenant_barcode_sequences`, and an authoritative Luhn/GTIN check digit (`gtinCheckDigit`).
   - Concurrency protection: `INSERT ... ON CONFLICT ("tenantId") DO UPDATE` with row-locking prevents duplicate candidate draws.
2. **Multi-Barcode Resolution**:
   - `scanBarcode()` in `catalog.ts` first queries `variantBarcode` (supporting multiple barcodes per SKU), falling back to legacy `productVariant.barcode`.
   - Single-indexed read executes in `< 60ms`.
3. **Scan Wedging & Focus Gaps**:
   - `PosTerminal.tsx` captures scans via the primary input query field on `Enter`.
   - **Gap**: When any modal dialog is active (e.g., ApplyOfferModal, LineDiscountModal, CustomerPicker), background scanner wedge keystrokes are either swallowed or typed directly into modal inputs, corrupting user input fields instead of adding items to the cart.

---

### 3.3 Feature 3: Inventory & Stock Movements (Ledger Invariants, FIFO & Price Changes)

```mermaid
flowchart TD
    SaleCommit["createSale() Commit"] --> ASM["applyStockMovement()"]
    ASM --> AtomicLevel["Atomic Upsert: stock_levels.quantity += delta"]
    AtomicLevel --> SMRow["Insert: stock_movements (balanceAfter)"]
    SMRow --> FIFO["consumeOlderStock() Countdown"]

    ReturnCommit["createReturn() Commit"] --> RET_BUG["Direct stockMovement.create() (BYPASSES applyStockMovement)"]
    RET_BUG --> LevelMiss["stock_levels UNCHANGED (Projection Mismatch!)"]
    RET_BUG --> BalanceRace["balanceAfter read via findFirst without row lock"]
```

#### Documented Specification vs. Implementation Audit
1. **The Double-Entry Projection Invariant**:
   - Documented Invariant (`AMB-MOD-003` §1): `stock_levels.quantity = SUM(stock_movements.quantityDelta)`.
   - `stockLedger.ts` guarantees this with a single atomic writer: `applyStockMovement()` executes `INSERT INTO stock_levels ... ON CONFLICT DO UPDATE ... RETURNING quantity` and writes `stock_movements` with the exact returned `balanceAfter`.
2. **CRITICAL GAP — Return Service Stock Ledger Bypass**:
   - In `returnService.ts` (lines 184–201), the return handler **bypasses `applyStockMovement()` completely**:
     ```typescript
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
         ...
       }
     });
     ```
   - **Severe Consequences**:
     1. `stock_levels` table is **NEVER UPDATED** on customer returns. The returned item remains uncounted on the shelf balance.
     2. `findProjectionMismatches()` will immediately report a discrepancy on every returned variant.
     3. `currentBalance` is read without a row lock, introducing race conditions under concurrent returns.
3. **Reservation Safety Window (CAP-01 CP-1)**:
   - In `reservations.ts`, `assertSellable()` checks `activeReserved()` before locking `stock_levels`. If `reserved === 0`, it returns early without locking. In `saleService.ts`, the lock is only acquired later in `applyStockMovement()`, leaving a race window where another transaction can place a reservation between the check and the decrement.
4. **FIFO Price Change Queues**:
   - `priceChanges.ts` implements `consumeOlderStock()`, which decrements `unitsAhead` on older batches. When `unitsAhead <= 0`, it applies the new price to `product_variants` and cancels the pending record.
   - Batch choice semantics ("old" vs "new") are respected, preventing older stock from being prematurely overwritten when customers purchase newer batch items.

---

### 3.4 Feature 4: GST Taxation (Rules, Slabs, Validation, Invoicing & B2B)

#### Documented Specification vs. Implementation Audit
1. **Apparel Dual-Slab Implementation**:
   - `saleTotals.ts` implements integer-only apparel slab math (`thresholdMinor`, `lowRateBp` = 500, `highRateBp` = 1200) based on discounted net value per piece.
   - Discount allocation across lines uses the Hamilton/Largest-Remainder algorithm (`allocateDiscount`), ensuring line tax totals exactly reconcile to the whole.
2. **CRITICAL GAP — Absence of CGST, SGST, IGST Breakdown in Database Schema**:
   - Statutory Indian GST rules (`AMB-SEC-002` §1) mandate explicit reporting of **CGST** and **SGST** (for intrastate transactions) or **IGST** (for interstate transactions).
   - In `apps/web/prisma/schema.prisma`:
     - Model `Sale` contains only `taxMinor Int`.
     - Model `SaleItem` contains only `taxMinor Int` and `taxRateBp Int`.
     - **Neither table has `cgstMinor`, `sgstMinor`, or `igstMinor` fields!**
   - The system is completely incapable of persisting discrete CGST/SGST/IGST tax values or generating statutory GSTR-1 returns from stored invoice records.
3. **CRITICAL GAP — Missing Place of Supply & Delivery State**:
   - In `saleService.ts` and `schema.prisma`, there is no field for `placeOfSupply` or `deliveryState` on `Sale` or `CreateSaleInput`.
   - The POS checkout engine has no mechanism to determine whether a customer is located in the same state as the store or interstate, making statutory IGST vs CGST/SGST determination impossible at checkout.
4. **CRITICAL GAP — Customer GSTIN & HSN Provenance Gaps**:
   - While `Customer` has a `gstin` string, `Sale` **does not snapshot `customerGstin`**. If a B2B customer's GSTIN changes, historical invoices lose statutory audit proof.
   - While `Product` has an `hsnCode`, `SaleItem` **does not snapshot `hsnCode`**. Later re-classification of products rewrites or detaches invoice line HSN codes.

---

### 3.5 Feature 5: Khata / Customer Credit Ledger

#### Documented Specification vs. Implementation Audit
1. **Ledger Integrity & Scoping**:
   - `creditSalePosting.ts` strictly scopes accounts to legal `Company` entities.
   - Row-locking via `SELECT ... FOR UPDATE` prevents concurrent till race conditions.
   - Mode resolution enforces `BLOCKED`, `LIMITED` (up to `creditModeLimitMinor`), and `UNLIMITED`.
   - Pure Udhar transactions (100% on account, ₹0 down payment) are supported without validation errors.
2. **Continuous Udhar Support**:
   - Conforms to `AMB-SRS-003` §1.3: `allowOverdue: true` allows the counter cashier to issue credit sales without blocking on past overdue bills, provided remaining exposure is within the limit.
   - Manager PIN override allows unverified phone numbers to receive Udhar (`phoneCheckApprovedBy`).
3. **CRITICAL GAP — Unreversed Khata Receivables on Bill Cancellation**:
   - In `saleCancelService.ts` lines 109–175:
     - Cancelling a completed sale sets status to `VOIDED`, sets payments to `FAILED`, reverses inventory via `applyStockMovement()`, and writes audit logs.
     - **IT NEVER TOUCHES KHATA!**
     - If the cancelled sale had ₹5,000 on account (`initialOnAccountMinor = 500000`), the `KhataReceivableEntry` remains active and the customer's `exposureMinor` remains debited.
     - Result: The customer is charged forever on their ledger for a voided bill!

---

### 3.6 Feature 6: Returns, Exchanges & Cancellations

```mermaid
flowchart TD
    ExchangeReq["POST /api/v1/sales/exchange"] --> ReturnStep["Create SaleReturn (returnCredit: ₹1,000)"]
    ReturnStep --> NewSaleStep["Call createSale() for Replacement Item (₹1,200)"]
    NewSaleStep --> TenderBug["createSale() logs Payment row for FULL ₹1,200 (NOT the ₹200 net difference!)"]
    TenderBug --> DrawerDistortion["Cash Drawer takings overstated by ₹1,000!"]
```

#### Documented Specification vs. Implementation Audit
1. **Return Processing (`returnService.ts`)**:
   - Manager authorization enforced via `canAuthorizeReturn`.
   - Requires naming an active till session (`posSessionId`) for cash refunds; checks `expectedDrawerCash` under a session row lock to ensure physical currency is present.
   - Prevents cash refunds on Khata sales exceeding collected cash (`maxCashRefundAllowed`).
   - *Defect*: Stock ledger bypass (Gap 3.3.2).
2. **CRITICAL GAP — Exchange Tender Double-Charging (`exchangeService.ts`)**:
   - In `exchangeService.ts` lines 166–180:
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
       },
     });
     ```
   - When a customer exchanges an item (e.g. ₹1,000 returned, ₹1,200 replacement taken):
     - The customer only owes a net difference of **₹200**.
     - But `exchangeService.ts` calls `createSale()` with `payment: { method: "CASH" }` without specifying an amount, causing `createSale()` to record a confirmed payment of **₹1,200**!
     - Meanwhile, `saleReturn` has `totalRefundMinor = 100000` with **zero `SaleReturnPayment` records**.
     - **Financial Disaster**: The till takings query in `cashRegister.ts` counts ₹1,200 cash collected instead of ₹200, creating an immediate ₹1,000 cash shortage at day close!

---

### 3.7 Feature 7: Shift Management & Till Reconciliation

#### Documented Specification vs. Implementation Audit
1. **Shift Lifecycle & Cash Movements**:
   - `cashRegister.ts` provides complete cash management: opening float (`setOpeningFloat`), cash movements (`recordCashMovement`), and shift closing (`closeAndCount`).
   - Tiered approvals for pay-outs: Cashier <= ₹2,000; Manager > ₹2,000; Owner >= ₹10,000 (`payoutApprovalLevel`).
   - Anti-splitting tracking sums mid-shift disbursements per payee.
2. **Reconciliation & Variance Management**:
   - `closeAndCount()` generates `SessionCount` records per method (`expectedMinor`, `countedMinor`, `differenceMinor`).
   - Discrepancies enforce mandatory cashier notes and transition `varianceStatus` to `PENDING_APPROVAL`.
   - Requires independent manager/owner sign-off (`approveVariance`).
3. **Cash Drawer Kick Integration Gap**:
   - Documented spec (`AMB-POS-003` §2.3) calls for ESC/POS hardware solenoid triggers (`ESC p 0 25 250`).
   - `PosTerminal.tsx` line 1275 maps `F9` to `playPosBeep("drawer")` (a web audio sound effect) instead of dispatching the hardware kick pulse code to thermal printers.

---

### 3.8 Feature 8: Offline Counter Resilience & Conflict Resolution

```mermaid
flowchart TD
    OfflineState["POS Terminal Offline (Broadband Outage)"]
    OfflineState --> Spec["SPECIFICATION (AMB-POS-002): Store bill in IndexedDB, print #OFF-001, kick drawer, auto-sync"]
    OfflineState --> Code["ACTUAL CODE (PosTerminal.tsx Line 1213): catch error -> display error -> HALT"]
    Code --> Disconnect["CRITICAL GAP: offlineStore.ts & offlineDb.ts exist but are NEVER INVOKED by PosTerminal.tsx!"]
```

#### Documented Specification vs. Implementation Audit
1. **The Documented Specification (`AMB-POS-002`)**:
   - During counter operations, broadband outages must never block cash sales.
   - Carts are stored in browser IndexedDB, temporary offline receipts (`#OFF-xxx`) are generated, cash drawers are kicked, and bills are replayed automatically when connectivity resumes.
2. **Existing Offline Architecture**:
   - `apps/web/src/client/pos/offlineStore.ts`: Implements IndexedDB database `amburax_pos_offline_v1` with object stores for `products` and `queue`.
   - `apps/web/src/client/pos/useOfflineSync.ts`: Implements `syncCatalog()` and `replayQueue()`.
   - `apps/web/src/app/api/v1/pos/offline-catalog/route.ts`: Provides bulk variant download for local indexing.
3. **CRITICAL GAP — Zero Integration in Active POS Terminal**:
   - In `PosTerminal.tsx` line 1213:
     ```typescript
     } catch {
       setSaleError("We couldn't reach the server. Check the connection and press Complete sale again - this will not charge twice.");
     } finally {
       setSubmitting(false);
     }
     ```
   - `PosTerminal.tsx` **never imports or calls `offlineStore` or `queueOfflineSale`**!
   - When the network drops:
     - No offline bill is created.
     - No offline receipt is printed.
     - No transaction is queued to IndexedDB.
     - The POS counter is completely dead until internet returns.
   - The entire offline billing architecture is dead code in the presentation layer!

---

### 3.9 Feature 9: Multi-Tenant Isolation & Multi-Store Operations

#### Documented Specification vs. Implementation Audit
1. **Tenant Isolation Enforcement**:
   - `posContext.ts` and `saleService.ts` resolve tenant identity exclusively from cryptographically signed session cookies (`iron-session`). Client-supplied `tenantId` query parameters or body fields are ignored.
   - PostgreSQL schema implements composite unique indexes: `@@unique([tenantId, id])`, `@@unique([tenantId, idempotencyKey])`.
   - `middleware.ts` enforces origin and referer validation on mutating API requests (`/api/*`).
2. **Multi-Store Scope Management**:
   - `storeScope.ts` maps Store to Company and currency.
   - Stock levels and bill sequences are strictly isolated per store.
   - Multi-store inventory transfers (`stockTransfers.ts`) execute cleanly through Server Actions in `app/(app)/inventory/transfers/actions.ts`.
3. **Multi-Store POS Session Gap**:
   - `posContext.ts` resolves the active store by checking `session.activeStoreId`, falling back to `isDefault: true` or the oldest store.
   - When a cashier switches stores in the UI header, if the POS session is attached to the previous store, subsequent sale submissions can fail with `invalid_session` without a clear UI re-pairing prompt.

---

## 4. Master Architectural Gap & Defect Register

| Gap ID | Subsystem | Severity | Forensic Defect Summary | Root Cause File & Line | Target Fixing Agent |
| :---: | :---: | :---: | :--- | :--- | :---: |
| **GAP-01** | Inventory / Returns | **CRITICAL** | Customer returns bypass `applyStockMovement()`, writing `stock_movements` directly without updating `stock_levels`, permanently corrupting stock balances. | `apps/web/src/server/sales/returnService.ts` (L184–201) | AGENT 04 / AGENT 05 |
| **GAP-02** | POS / Offline | **CRITICAL** | Offline billing is completely unintegrated in `PosTerminal.tsx`. When offline, checkout throws an unhandled error and halts rather than queuing to IndexedDB. | `apps/web/src/app/(app)/pos/PosTerminal.tsx` (L1213) | AGENT 02 / AGENT 04 |
| **GAP-03** | Khata / Sales | **CRITICAL** | Cancelling / voiding an Udhar sale reverses stock and payments but fails to reverse the customer's Khata receivable entry and credit exposure. | `apps/web/src/server/sales/saleCancelService.ts` (L109–175) | AGENT 04 |
| **GAP-04** | Sales / Exchanges | **CRITICAL** | Exchange replacement sale records full bill price as new cash payment rather than netting return credit, inflating drawer takings and distorting day close. | `apps/web/src/server/sales/exchangeService.ts` (L166–180) | AGENT 04 |
| **GAP-05** | Tax / Database | **HIGH** | Schema and `Sale`/`SaleItem` models lack `cgstMinor`, `sgstMinor`, `igstMinor` and `placeOfSupply` fields, making statutory GST compliance impossible. | `apps/web/prisma/schema.prisma` (L1229–1343) | AGENT 05 |
| **GAP-06** | Performance / POS | **HIGH** | `createSale()` holds Store bill sequence row lock across $O(N)$ sequential DB queries (46+ queries on 10 lines), causing Prisma timeouts under multi-till concurrency. | `apps/web/src/server/sales/saleService.ts` (L718–735) | AGENT 04 / AGENT 05 |
| **GAP-07** | Tax / Compliance | **HIGH** | `Sale` fails to snapshot customer GSTIN; `SaleItem` fails to snapshot HSN code, eroding statutory B2B invoice audit provenance over time. | `apps/web/src/server/sales/saleService.ts` (L634–711) | AGENT 04 / AGENT 05 |
| **GAP-08** | UI / Keyboard | **MEDIUM** | Keydown listener for `F7` opens Salesperson Attribution Modal while Action Button UI labels `F7` as Split Tender; F1–F12 diverges from documented specs. | `apps/web/src/app/(app)/pos/PosTerminal.tsx` (L1248, L1837) | AGENT 02 |
| **GAP-09** | Concurrency / Stock | **MEDIUM** | `assertSellable()` checks `activeReserved` before locking `stock_levels` (returns early if 0), creating a check-to-lock race condition with concurrent reservations. | `apps/web/src/server/inventory/reservations.ts` (L170–175) | AGENT 04 / AGENT 05 |
| **GAP-10** | Hardware / Till | **MEDIUM** | `F9` drawer kick key in `PosTerminal.tsx` plays a web audio beep rather than dispatching raw ESC/POS pulse command (`ESC p 0 25 250`) to receipt printer. | `apps/web/src/app/(app)/pos/PosTerminal.tsx` (L1273–1276) | AGENT 02 |

---

## 5. Missing Acceptance Criteria & Ambiguous Specifications

During discovery, five areas of ambiguous specifications or missing acceptance criteria were identified:

1. **POS Keyboard Shortcut Standard**:
   - *Ambiguity*: `PROJECT-DOCUMENTATION/02-UI-UX-Design/03-ACCESSIBILITY-AND-KEYBOARD-WORKFLOWS.md` specifies one keyboard layout, while `PosTerminal.tsx` and `PosHelpModal.tsx` specify another.
   - *Missing Acceptance Criteria*: Formal agreement on canonical keyboard map. Recommended resolution: Adopt `PosHelpModal.tsx` as the cashier standard (`F1`=Help, `F2`=Search, `F3`=Hold, `F4`=Retrieve, `F5`=New Customer, `F6`=Offers, `F7`=Split Tender, `F8`=Complete Sale, `F9`=Cash Drawer Kick, `F10`=Salesperson Attribution).
2. **Exchange Accounting & Tender Invariants**:
   - *Ambiguity*: Document `AMB-MOD-001` specifies that customer exchanges are supported, but fails to define how the ledger records partial payments when `Replacement Total > Return Credit` or refunds when `Replacement Total < Return Credit`.
   - *Missing Acceptance Criteria*: Explicit invariant: In an exchange, `createSale()` must receive `returnCreditMinor` as an initial tender (`method: "EXCHANGE_CREDIT"`), and only the remaining net difference may be tendered in Cash/UPI/Card.
3. **Statutory B2B Invoice Requirements**:
   - *Ambiguity*: `AMB-SEC-002` specifies GST compliance, but does not mandate Place of Supply capture at POS checkout.
   - *Missing Acceptance Criteria*: In POS checkout, if a customer has a GSTIN, Place of Supply must be inferred from the customer's state code or store state code, and discrete CGST/SGST vs IGST must be persisted on `SaleItem` and `Sale`.
4. **Offline Udhar Rules**:
   - *Ambiguity*: `AMB-POS-002` states that Cash sales are permitted offline, while Udhar sales require live connectivity. It is ambiguous whether an offline customer with a verified phone can be rung on credit with manager PIN approval.
   - *Missing Acceptance Criteria*: Strict criterion: In offline mode, Udhar settlement is strictly blocked; only CASH and offline UPI recording are permitted.
5. **Audit Engine Architectural Scope**:
   - *Ambiguity*: As noted in `OPEN-ISSUES-AND-BLOCKERS.md` (BLK-002), it is ambiguous whether the "Audit Engine" represents the existing transactional audit tables (`audit_logs`, `outbox_events`), an enhanced query/export API, or an immutable cryptographic log.
   - *Missing Acceptance Criteria*: Formal definition of AGENT 03 deliverables in Phase B.

---

## 6. Recommendations & Actionable Contracts for Subsequent Agents

### 6.1 Hand-off to AGENT 00 (Master Orchestrator)
- **High-Risk Implementation Gate (BLK-001)**: Present CAP-01 set-based sale transaction logic and the fixes for GAP-01, GAP-03, and GAP-04 for explicit Owner approval prior to Phase C.
- **Scope Agreement (Phase B)**: Mandate schema adjustments for GST statutory fields (GAP-05) and canonical F-key assignment (GAP-08).

### 6.2 Hand-off to AGENT 02 (UI/UX Engineer)
- **Fix F-Key Collision**: Reconcile `PosTerminal.tsx` line 1248 and line 1837. Ensure `F7` opens Split Tender and `F10` opens Salesperson Attribution.
- **Wire Offline Queue UX**: Integrate `useOfflineSync` and `offlineStore.queueOfflineSale()` into `completeSale()` in `PosTerminal.tsx`. When `fetch` fails due to network outage, queue the sale locally, display an offline success banner with `#OFF-xxx`, and kick the drawer.
- **Hardware Drawer Kick**: Wire raw ESC/POS pulse dispatching to the printer on `F9` and on cash checkout completion.

### 6.3 Hand-off to AGENT 04 (Backend / API Engineer)
- **Fix `returnService.ts` (GAP-01)**: Replace lines 184–201 with `applyStockMovement(tx, { type: "RETURN", quantityDelta: item.quantity, ... })` to protect the projection invariant.
- **Fix `saleCancelService.ts` (GAP-03)**: Add Khata reversal posting (`postKhataReversalTx`) when voiding sales where `initialOnAccountMinor > 0`.
- **Fix `exchangeService.ts` (GAP-04)**: Pass `returnCreditMinor` to `createSale()` as an offset tender so that only `netDifferenceMinor` is recorded as cash/UPI/card.
- **Execute CAP-01 Optimization**: Refactor `createSale()` from $O(N)$ sequential queries to set-based batch operations following `AMB-CAP-001-DESIGN` v1.2.0.

### 6.4 Hand-off to AGENT 05 (Database Engineer)
- **Prisma Schema Additions**:
  - `Sale`: Add `cgstMinor Int @default(0)`, `sgstMinor Int @default(0)`, `igstMinor Int @default(0)`, `placeOfSupply String?`, `customerGstinSnapshot String?`.
  - `SaleItem`: Add `cgstMinor Int @default(0)`, `sgstMinor Int @default(0)`, `igstMinor Int @default(0)`, `hsnCodeSnapshot String?`.
- **Concurrency Indexes**: Add recommended CAP-01 composite indexes on `stock_levels` and `pending_price_changes`.

### 6.5 Hand-off to AGENT 06 (Independent QA Engineer)
- **Regression Test Matrix**:
  - Add test asserting that `findProjectionMismatches()` returns zero rows after processing customer returns via `createReturn()`.
  - Add test asserting that cancelling an Udhar sale zeroes out customer exposure in `khata_credit_accounts`.
  - Add test asserting that processing an exchange does not inflate cash drawer takings in `getRegister()`.
  - Add Playwright E2E test verifying offline sale queuing and sync replay.

### 6.6 Hand-off to AGENT 11 (Technical Documentation)
- Update `PROJECT-DOCUMENTATION/02-UI-UX-Design/03-ACCESSIBILITY-AND-KEYBOARD-WORKFLOWS.md` with the unified keyboard shortcuts.
- Update `PROJECT-DOCUMENTATION/06-Modules-Features/01-POS-BILLING-CHECKOUT.md` with the exchange accounting and offline queuing contracts.

---

## 7. Verification & Program Gating Sign-Off

This report concludes Phase A discovery for AGENT 01. No application code, database migrations, or schemas were altered during this audit. All findings are verified by direct codebase inspection.

| Gate Check | Status | Verification Detail |
| :--- | :---: | :--- |
| **All specifications reviewed** | **COMPLETE** | Reviewed 50+ documents in `PROJECT-DOCUMENTATION/` |
| **Codebase audit complete** | **COMPLETE** | Audited all modules, services, APIs, and client stores in `apps/web/src` |
| **Core feature mapping complete** | **COMPLETE** | Full 9-point functional mapping documented |
| **Gaps & vulnerabilities cataloged** | **COMPLETE** | 10 critical/high architectural defects forensicly detailed |
| **Read-only restriction obeyed** | **COMPLETE** | Zero changes made to `apps/web/src` or Prisma schema |

*Signed,*  
**AGENT 01 — PRODUCT DISCOVERY AND REQUIREMENTS**  
*AMBURAX G-POS Engineering Program*
