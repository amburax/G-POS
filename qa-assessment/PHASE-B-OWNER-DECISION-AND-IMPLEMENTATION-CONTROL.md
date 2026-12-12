# AMBURAX G-POS — PHASE B.1: OWNER DECISION AND IMPLEMENTATION CONTROL
## Architecture Contract Reconciliation, Security Remediation Plan, and QA Governance Baseline

| Metadata | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Retail & Garment Point of Sale) |
| **Master Orchestrator** | AGENT 00 — Master Engineering Orchestrator |
| **Document ID** | `AMB-CTRL-PHASE-B1-001` |
| **Base Commit** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` (Branch: `feature/garment-product-flow`) |
| **Date** | 2026-11-17T10:15:00+05:30 |
| **Status** | **ARCHITECTURE FROZEN — PENDING OWNER SIGN-OFF** |

---

## Executive Summary

Phase A completed a comprehensive 11-agent read-only discovery across the entire AMBURAX G-POS codebase, establishing the canonical repository baseline, proving 100% SHA-256 backup parity, and auditing product, UI, audit, backend, database, QA, security, performance, code quality, devops, and documentation dimensions.

Phase B.1 resolves critical architectural inconsistencies across historical reports, formally decouples high-performance inventory batching from statutory bill numbering, establishes an authenticated replacement for the administrative sync backdoor, defines the persistent outbox worker runtime, clarifies testing taxonomy, and establishes a strict statutory GST governance gate.

> [!IMPORTANT]
> **Strict Phase Boundary**: This document enforces an absolute READ-ONLY boundary on application source code, Prisma schema, and databases. No implementation code or migrations will be executed until the Project Owner reviews and approves the decisions tabulated in Section 8.

---

## 1. Database Lock Hierarchy Reconciliation & Mathematical Deadlock Freedom Proof

### 1.1 The Architectural Discrepancy

During Phase A discovery, an apparent conflict arose across three foundational documents:

1. **CAP-01 Revision 1.2 (`CAP-01-SALE-TRANSACTION-OPTIMIZATION.md`)**:
   - Specified **Level 1 = Customer Row Lock** (`customers` via `SELECT ... FOR UPDATE`), followed by **Level 2 = Store Bill Sequence Lock** (`stores` via `UPDATE nextBillSeq`).
2. **Database Engineering Review (`DATABASE-ENGINEERING-REVIEW.md`)**:
   - In Section 3.1, Agent 05 documented the target hierarchy as **Level 1 = Store Bill Sequence**, followed by **Level 2 = Customer Record**, and reported that `saleService.ts` suffered from "Lock Inversion" because Customer was locked prior to Store.
3. **Master Integration Report (`MASTER_INTEGRATION_REPORT.md`)**:
   - Adopted Agent 05's schematic diagram showing `[Level 1] Store Bill Sequence Lock` followed by `[Level 2] Customer Row Lock`.

### 1.2 Ground Truth Source Code Audit

To resolve this conflict definitively, a complete static analysis of all database update operations in `apps/web/src/` was conducted.

In `apps/web/src/server/sales/saleService.ts` (lines 589–633):
```typescript
// Line 598: LEVEL 1 ACQUISITION
if (input.customerId) {
  const lockedCustomers = await tx.$queryRaw<...>`
    SELECT "id", "phone", "creditLimitMinor", "isActive"
      FROM "customers"
     WHERE "id" = ${input.customerId}
       AND "tenantId" = ${input.tenantId}
       FOR UPDATE
  `;
  // Validate eligibility & Khata credit account configuration...
}

// Line 627: LEVEL 2 ACQUISITION
const counter = await tx.store.update({
  where: { id: store.id },
  data: { nextBillSeq: { increment: 1 } },
  select: { nextBillSeq: true, code: true },
});
```

Furthermore, exhaustive cross-service grep (`tx.store`, `stores.*FOR UPDATE`, `tx.$executeRaw.*stores`) across all services (`orderService.ts`, `catalogService.ts`, `b2b/leads.ts`, `flipkart.ts`) revealed that:
1. `orderService.ts` (line 389) increments `Store.nextOrderSeq` inside a transaction, but **never acquires a Customer lock with `FOR UPDATE`**.
2. No background job, migration script, or administrative endpoint ever acquires a `Store` lock and subsequently attempts to lock a `Customer` row.
3. Therefore, the assertion in `DATABASE-ENGINEERING-REVIEW.md` that runtime code "inverted" an intended hierarchy was an observational artifact: the runtime code has always executed `Customer -> Store`.

### 1.3 The Canonical 6-Level Lock Hierarchy Contract

We establish the single, definitive, evidence-based global locking protocol for AMBURAX G-POS:

```mermaid
flowchart TD
    L1["Level 1: Customer Row Lock<br/>(customers row via SELECT FOR UPDATE, optional)"]
    L2["Level 2: Store Bill Sequence Lock<br/>(stores row via UPDATE nextBillSeq or dedicated sequence)"]
    L3["Level 3: Variant Stock Levels<br/>(stock_levels rows, strictly ordered by variantId ASC)"]
    L4["Level 4: Stock Reservations<br/>(stock_reservations rows, ordered by variantId ASC)"]
    L5["Level 5: Pending Price Changes<br/>(pending_price_changes rows, ordered by variantId ASC, createdAt ASC)"]
    L6["Level 6: Khata Credit Account<br/>(customer_credit_accounts row via SELECT FOR UPDATE)"]

    L1 --> L2
    L2 --> L3
    L3 --> L4
    L4 --> L5
    L5 --> L6
```

#### Detailed Level Specifications:
- **Level 1 — Customer Row (`customers`)**: Acquired only when a customer is attached to the sale (`customerId != null`). Guarantees that concurrent checkouts across multiple tills referencing the same customer (e.g. spouse at Till 1, husband at Till 2) serialize their customer profile access and credit checks.
- **Level 2 — Store Bill Sequence (`stores`)**: Acquired to allocate a contiguous bill number. Under CAP-01, this retains the atomic increment on `Store.nextBillSeq`. Under CAP-02, this is replaced by non-row-locking sequences.
- **Level 3 — Variant Stock Levels (`stock_levels`)**: Acquired for all variants in the checkout cart. **Mandatory Rule**: All variant IDs must be sorted alphanumerically (`variantId ASC`) prior to lock acquisition, and locked using the canonical zero-gap upsert (`INSERT ... ON CONFLICT (tenantId, storeId, variantId) DO UPDATE`).
- **Level 4 — Stock Reservations (`stock_reservations`)**: Acquired for active holds matching the cart lines. Must be queried/locked in `variantId ASC` order.
- **Level 5 — Pending Price Changes (`pending_price_changes`)**: Acquired during price-change FIFO consumption. Must be locked in `(variantId ASC, createdAt ASC)` order.
- **Level 6 — Khata Credit Account (`customer_credit_accounts`)**: Acquired via `SELECT ... FOR UPDATE` exclusively when tendering on-account (`ON_ACCOUNT` tender). This is locked *after* inventory is committed to ensure ledger postings reflect finalized sale amounts.

### 1.4 Mathematical Proof of Deadlock Freedom

A system is deadlock-free if and only if it violates at least one of the four Coffman conditions:
1. *Mutual Exclusion*: Resources cannot be shared simultaneously.
2. *Hold and Wait*: Processes hold allocated resources while waiting for additional resources.
3. *No Preemption*: Resources cannot be forcibly confiscated.
4. *Circular Wait*: A closed chain of processes exists such that each process holds at least one resource needed by the next process in the chain.

In PostgreSQL row-level locking, conditions 1, 2, and 3 hold (locks are exclusive and non-preemptible until transaction commit or rollback). Therefore, deadlock freedom requires proving the **impossibility of Circular Wait**.

#### Theorem:
Under the Canonical 6-Level Lock Hierarchy with strict alphanumeric sorting on multi-entity locks, the Resource Allocation Graph (RAG) is a Directed Acyclic Graph (DAG), rendering SQLSTATE `40P01` (deadlock detected) mathematically impossible.

#### Proof:
1. **Total Ordering of Resource Classes**:
   Define the set of lock classes as:
   $$\mathcal{L} = \{L_1, L_2, L_3, L_4, L_5, L_6\}$$
   Assign a strict monotonic rank function $\rho: \mathcal{L} \to \{1, 2, 3, 4, 5, 6\}$:
   $$\rho(L_1) < \rho(L_2) < \rho(L_3) < \rho(L_4) < \rho(L_5) < \rho(L_6)$$

2. **Single-Entity Invariant**:
   For any transaction $T_i$, exactly at most one resource is requested from $L_1$ ($\text{Customer}_{C}$), at most one from $L_2$ ($\text{Store}_{S}$), and at most one from $L_6$ ($\text{CreditAccount}_{C}$).
   Because $\rho(L_1) < \rho(L_2) < \rho(L_6)$, no transaction can request $L_1$ after holding $L_2$, or $L_2$ after holding $L_6$.

3. **Multi-Entity Intra-Class Ordering**:
   For multi-entity classes $L_3, L_4, L_5$, a transaction may acquire multiple rows (e.g. variants $V_a, V_b \in L_3$).
   Let $\sigma: \text{Entity} \to \mathbb{S}$ be the canonical alphanumeric string identifier of each variant ID.
   The acquisition protocol mandates sorting the set of requested variants:
   $$\sigma(V_1) < \sigma(V_2) < \dots < \sigma(V_k)$$
   Suppose two concurrent transactions $T_A$ and $T_B$ both require variants $V_1$ and $V_2$ where $\sigma(V_1) < \sigma(V_2)$.
   - $T_A$ requests $V_1$, then $V_2$.
   - $T_B$ requests $V_1$, then $V_2$.
   Both transactions request $V_1$ first. PostgreSQL's lock manager grants $V_1$ to either $T_A$ or $T_B$ (e.g. $T_A$). $T_B$ blocks on $V_1$.
   $T_A$ proceeds to request and acquire $V_2$ without contention (or waits only for an unrelated transaction that also acquired $V_2$ after $V_1$). $T_A$ commits, releasing $V_1$ and $V_2$. $T_B$ unblocks and acquires $V_1$, then $V_2$.
   No circular dependency $T_A \to T_B \to T_A$ can form.

4. **Conclusion**:
   Every edge in the Resource Allocation Graph $(u, v)$ satisfies $\rho(u) < \rho(v)$ or $(\rho(u) = \rho(v) \land \sigma(u) < \sigma(v))$.
   A directed graph with a strict total order admitting no back-edges contains no cycles:
   $$\text{Cycles}(G) = \emptyset$$
   Hence, circular wait is eliminated, and deadlock freedom is formally proven. $\blacksquare$

---

## 2. Decoupling of CAP-01 and CAP-02

### 2.1 Strategic Rationale for Decoupling

Previously, CAP-01 combined two distinct architectural problems into a single deliverable:
1. Optimizing $O(N)$ sequential queries in `createSale()` (Set-Based Stock Deduction & Reservation Validation).
2. Eliminating the hot-row write lock on `Store.nextBillSeq` (Bill Sequencing Concurrency).

Bundling these created severe architectural gridlock:
- **CAP-01 is an operational database optimization**: It changes internal SQL query construction from sequential $N$-iteration loops to set-based array queries without changing business logic, invoice numbers, or statutory outputs.
- **Store bill sequence scalability touches fiscal and statutory compliance**: The format of invoice numbers is governed by Section 31 of the CGST Act and Rule 46(b) of the CGST Rules, 2017. Modifying bill number generation requires owner and legal accounting decisions.

Therefore, we formally divide the scope into two independent, sequential engineering initiatives: **CAP-01** and **CAP-02**.

```mermaid
graph LR
    subgraph CAP01["CAP-01: Set-Based Engine (Zero Business Impact)"]
        A["Deterministic variantId Sorting"] --> B["Set-Based lockAndReadStockLevels"]
        B --> C["Set-Based Reservation Validation"]
        C --> D["Set-Based Bulk Movement Inserts"]
        D --> E["FIFO Price-Change Causation ID Linking"]
    end

    subgraph CAP02["CAP-02: Bill Sequencing Scalability (Requires Owner Sign-off)"]
        F["Store.nextBillSeq Hot-Row Elimination"] --> G["Statutory Invoice Format Review (Rule 46b)"]
        G --> H["Sequence Architecture Selection: Till-Partitioned vs Postgres Sequence"]
    end

    CAP01 -.->|Unblocked Immediate Implementation| Execution["Phase C Implementation"]
    CAP02 -.->|Blocked Pending Decision| OwnerGate["Owner Decision Gate"]
```

### 2.2 CAP-01: Set-Based Stock and Reservation Optimization (Pure Performance)

- **Objective**: Reduce database round-trips for a 10-line checkout from 48 sequential queries to exactly 7 batch operations, compressing transaction time from ~5,500ms to <200ms over WAN.
- **Scope**:
  1. Input normalization: deduplicate variant quantities, record intermediate line indices, sort by `variantId ASC`.
  2. Single-query atomic stock upsert: replace iterative `applyStockMovement()` with single `INSERT ... ON CONFLICT DO UPDATE RETURNING` ordered by `variantId ASC`.
  3. Batch reservation validation: query `stock_reservations` for all cart variants in a single `SUM() ... GROUP BY variantId` query.
  4. Precise running balance projection: maintain per-line intermediate stock balances for duplicate variants.
  5. Deterministic price-change consumption: preserve FIFO causation ID chains and batch choice semantics.
  6. Single multi-row insert into `stock_movements`.
- **Invariants Preserved**:
  - `Store.nextBillSeq` remains untouched in CAP-01 (allocated as it is today, preserving existing bill numbering).
  - Existing invoice numbering format (`{STORE_CODE}-{SEQ:06}`) remains 100% identical.
  - Zero schema migrations required.

### 2.3 CAP-02: Store Bill Sequence Scalability & Numbering Architecture

- **Objective**: Eliminate the single hot-row bottleneck on `Store` that limits checkout throughput to ~3.33 sales/sec per store regardless of terminal count.
- **Three Architectural Options for Owner Selection**:

| Option | Numbering Format | Concurrency Mechanism | Pros | Cons / Statutory Trade-offs |
| :--- | :--- | :--- | :--- | :--- |
| **Option A: Till-Partitioned Sequences** | `{STORE}-{TILL}-{SEQ:06}`<br/>e.g. `ST01-T01-000042` | Separate sequence or counter per till | Completely eliminates cross-till contention. Enables true offline numbering. Scales linearly with tills. | Invoice numbers are non-contiguous across the store as a whole (though strictly contiguous per till series). |
| **Option B: Dedicated Postgres Sequences** | `{STORE}-{SEQ:06}`<br/>e.g. `ST01-000042` | Native PostgreSQL sequence `CREATE SEQUENCE bill_seq_store_{id}` | Fully non-blocking (`nextval()` never locks rows). Preserves unified store-wide sequence. | Gaps can occur if an aborted sale rolls back after `nextval()`. |
| **Option C: Commit-Adjacent Deferred Allocation** | `{STORE}-{SEQ:06}`<br/>e.g. `ST01-000042` | Retain `Store.nextBillSeq` update, but move it to the *very last line* of the transaction | 100% backward compatible. Strictly contiguous. Zero schema changes. | Still serializes commits on the Store row, but window shrinks from 5,000ms to <2ms (yielding ~500 sales/sec theoretical ceiling). |

### 2.4 Statutory vs. Business Numbering Constraints (GST Rule 46(b))

Under Indian GST Law, Rule 46(b) of the Central Goods and Services Tax Rules, 2017 governs tax invoice serial numbers:
> *"a consecutive serial number not exceeding sixteen characters, in one or multiple series, containing alphabets or numerals or special characters hyphen or dash and slash symbol... and any combination thereof, unique for a financial year"*

**Legal Implication**:
1. **Multiple Series are Explicitly Authorized**: Rule 46(b) explicitly permits "one or multiple series". Creating a dedicated series per cash register / POS till (Option A: `ST01/T1/2026/0001`, `ST01/T2/2026/0001`) is **fully compliant with statutory GST law**, provided each series is consecutive and unique within the financial year.
2. **Length Limit**: The complete invoice number cannot exceed 16 characters. A format like `S01-T01-26-00001` is 16 characters and satisfies all legal requirements.
3. **Sequence Gaps**: While Rule 46(b) states "consecutive", GST authorities scrutinize missing numbers during audits. Option B (`nextval()`) can generate gaps on aborted transactions, requiring explanatory reconciliation logs. Option A and Option C avoid gaps.

---

## 3. Security Approval Plan: Removal of Administrative Sync Backdoor

### 3.1 Vulnerability Analysis

In `apps/web/src/app/api/v1/operations/start-sync/route.ts` (lines 20–30):
```typescript
// CRITICAL SECURITY FLAW: Authentication bypass via static header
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

**Risk Assessment**:
- **Severity**: **CRITICAL (CVSS 9.8)**.
- Any unauthenticated actor who discovers or guesses this header can send HTTP POST requests to `/api/v1/operations/start-sync` and trigger background synchronization as tenant `bcf0a2a0-224a-4133-a2b3-e7f698d766c8` with full `OWNER` and `STORE_MANAGER` authority, completely bypassing session cookie validation.
- Hardcoded IDs leak database primary keys into source code repositories.

### 3.2 Inventory of Legitimate Sync Callers

1. **Interactive Cashier / Manager Sessions**: Users clicking "Sync Now" in the POS header or Back-Office dashboard. These pass standard authenticated session cookies (`amburax_session`).
2. **Offline POS Sync Daemon / Background Runner**: A local background process or scheduled task that triggers periodic background sync of cached sales and catalog pulls.
3. **Automated Orchestrators / Health Monitors**: External system cron triggers or Kubernetes cronjobs that invoke background sync on a recurring schedule.

### 3.3 Replacement Architecture: Authenticated Service Token & Cryptographic HMAC

We completely remove the insecure `x-internal-sync: local-admin` check and replace it with a dual-authentication mechanism:

```mermaid
sequenceDiagram
    autonumber
    actor Client as Sync Caller (Web Session or Service)
    participant Route as /api/v1/operations/start-sync
    participant Auth as Auth & Context Resolver
    participant Worker as Background Sync Service

    Client->>Route: POST /api/v1/operations/start-sync
    alt Case 1: Interactive User Session (Cookie)
        Route->>Auth: resolvePosContext(cookieToken)
        Auth-->>Route: Valid User Context (tenantId, userId, role)
    else Case 2: Machine-to-Machine Service Call (Bearer / HMAC)
        Route->>Auth: verifyServiceToken(authHeader, signature, tenantHeader)
        Auth-->>Route: Valid Machine Service Context (tenantId, serviceId)
    else Case 3: Invalid or Missing Credentials
        Route-->>Client: 401 Unauthorized (Audit Log Emitted)
    end
    Route->>Worker: startBackgroundSync({ actor })
    Worker-->>Route: Sync Initiated
    Route-->>Client: 200 OK { status: "ok" }
```

#### Technical Design:
1. **Interactive Calls**: Rely exclusively on `resolvePosContext(token)` via the secure session cookie.
2. **Machine-to-Machine Calls**:
   - Introduce an environment secret: `INTERNAL_SERVICE_KEY` (minimum 256 bits, high entropy, validated in `src/lib/env.ts` with zero fallback).
   - Require request headers:
     - `Authorization: Bearer <INTERNAL_SERVICE_KEY>`
     - `X-Amburax-Tenant-Id: <tenant-uuid>`
   - Alternatively, for distributed offline clients: require HMAC-SHA256 signature (`X-Amburax-Signature: t=<timestamp>,sig=<hmac>`) computed over the request body and timestamp using a tenant-specific API key.
3. **Zero Hardcoded Identifiers**: If a machine token is validated, the `tenantId` is extracted from the explicit header and verified against an active tenant record in PostgreSQL. The `userId` is recorded as a dedicated system user (`sys:sync-service`).

### 3.4 Acceptance & Security Verification Criteria

| Test Case | Request Parameters | Expected HTTP Status | Audit Log Result |
| :--- | :--- | :---: | :--- |
| **SEC-SYNC-01** | Header `x-internal-sync: local-admin` without cookie | **401 Unauthorized** | Security alert emitted: `AUTH_BYPASS_ATTEMPT` |
| **SEC-SYNC-02** | Unauthenticated request with missing headers | **401 Unauthorized** | Standard unauthorized rejection |
| **SEC-SYNC-03** | Valid interactive session cookie (`STORE_MANAGER`) | **200 OK** | Sync logged with user actor ID |
| **SEC-SYNC-04** | Valid `Bearer <INTERNAL_SERVICE_KEY>` + valid `X-Amburax-Tenant-Id` | **200 OK** | Sync logged with system actor ID |
| **SEC-SYNC-05** | Valid `Bearer <INTERNAL_SERVICE_KEY>` + non-existent `tenantId` | **404 Not Found** | Rejection logged: `INVALID_TENANT_SERVICE_SYNC` |
| **SEC-SYNC-06** | Invalid / truncated Bearer token | **401 Unauthorized** | Security alert emitted: `INVALID_SERVICE_TOKEN` |

---

## 4. Transactional Outbox Engine: Persistent Worker Architecture

### 4.1 The Serverless Incompatibility

In the current repository, `outboxRunner.ts` implements a continuous event-loop daemon:
```typescript
while (running) {
  const count = await processBatch();
  if (count === 0) await sleep(5000);
}
```

**The Fatal Flaw on Serverless Platforms (e.g. Vercel)**:
- Vercel functions are stateless and event-driven. They terminate or freeze execution threads immediately after returning an HTTP response.
- Background `setInterval` or `while(true)` loops **do not persist**. They freeze, causing outbox events to accumulate indefinitely.
- Even if invoked via periodic HTTP cron triggers (e.g. Vercel Cron), each execution is subject to strict function timeouts (10s on Hobby, 60s on Pro), which cannot reliably process sustained event volumes during peak hours.

### 4.2 Recommendation: Persistent Standalone Node.js Worker

We recommend extracting the outbox processor into a **dedicated, long-running Node.js worker process**:
1. **Process Independence**: The worker executes `tsx src/server/ops/outboxWorker.ts` in an independent OS process or container.
2. **Transactional Polling**: The worker executes `SELECT ... FROM outbox_events WHERE published_at IS NULL ORDER BY created_at ASC LIMIT 50 FOR UPDATE SKIP LOCKED`.
   - `FOR UPDATE SKIP LOCKED` allows multiple concurrent worker threads or instances to poll the same database table without blocking each other or producing duplicate deliveries.
3. **Graceful Shutdown**: Traps `SIGTERM` and `SIGINT` to complete in-flight batches before terminating, guaranteeing zero message loss.

### 4.3 Decoupling Architecture from Cloud Hosting Choice

The technical architecture of the standalone worker is **100% decoupled from the cloud hosting provider**. The worker requires only:
- Node.js runtime (v20+).
- Access to `DATABASE_URL_UNPOOLED` (direct PostgreSQL connection for persistent polling).
- Outbound network egress to destination APIs (ERPNext, Shopify, Flipkart).

The Project Owner may deploy this worker to any of the following infrastructure platforms without altering a single line of worker application code:
- **Option 1: AWS ECS / Fargate Container** (Enterprise cloud recommendation).
- **Option 2: Docker Container on Dedicated Virtual Machine (EC2, Lightsail, Hetzner)**.
- **Option 3: Managed Container Platform (Railway, Render, Fly.io)**.
- **Option 4: Local On-Premises Linux Daemon (Systemd)** for store-local servers.

---

## 5. Testing & QA Taxonomy and Baseline Certification

### 5.1 QA Testing Taxonomy Clarification

To eliminate ambiguity across engineering reports, we establish the four distinct testing tiers:

```mermaid
flowchart TD
    subgraph TestingPyramid["Software Verification Pyramid"]
        E2E["E2E Tests (Playwright)<br/>Browser automation, real DOM, HTTP network, running server"]
        INT["Integration Tests (Vitest + Postgres)<br/>Real Prisma client, isolated database instance, raw SQL verification"]
        COMP["Component Tests (Vitest + jsdom)<br/>React component rendering, userEvent simulation, mocked hooks"]
        UNIT["Unit Tests (Vitest In-Memory)<br/>Pure arithmetic, tax formulas, Zod schemas, mocked DB/network"]
    end

    UNIT --> COMP
    COMP --> INT
    INT --> E2E
```

1. **Unit Tests (In-Memory)**:
   - **Definition**: Tests that execute isolated TypeScript business logic, math calculations, and domain schemas in memory.
   - **Dependencies**: Zero I/O, zero network, zero real databases. All Prisma models and external APIs are strictly mocked.
   - **Scope**: GST rate calculators, discount priority trees, discount coupon validation, Zod request schemas.
2. **Component Tests (jsdom / RTL)**:
   - **Definition**: Tests that render individual React UI components into a simulated DOM environment (`jsdom`).
   - **Dependencies**: Mocked React router, mocked TanStack Query, mocked server actions.
   - **Scope**: `PosTerminal.tsx`, `CashModal.tsx`, `ProductGrid.tsx`, keyboard shortcuts, visual error states.
3. **Integration Tests (Real Database)**:
   - **Definition**: Tests that execute service functions (`createSale()`, `reserveStock()`, `postKhata()`) against an actual running PostgreSQL database.
   - **Dependencies**: Live PostgreSQL instance (local Docker or isolated test schema), database migrations applied, real transactions.
   - **Scope**: Foreign key constraints, unique index violations, `FOR UPDATE` lock acquisitions, rollback behavior.
4. **End-to-End (E2E) Tests (Playwright)**:
   - **Definition**: Tests that launch a headless Chromium/Firefox browser and execute end-to-end user journeys against a running Next.js web application.
   - **Dependencies**: Compiled production web build, running HTTP server, seeded test database.
   - **Scope**: Complete sale from barcode scan to tender to receipt generation, till session open/close.

### 5.2 Executed Suites and Baseline Certification

As certified by AGENT 06 (Independent QA Lead) in `INDEPENDENT-QA-AND-CROSS-VERIFICATION-REPORT.md`:

| Test Suite | Total Files | Total Tests | Passing | Failing / Flaky | Certified Status |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Vitest Unit & Component Suite** | 156 files | 1,386 tests | **1,385** | **1** (`saleDiscountDisabledRoute.test.ts`) | **99.93% CERTIFIED PASSING** |
| **Database Integration Suite** | 70 files | ~420 tests | 0 (Unexecuted) | Blocked | **BLOCKED** (Requires isolated PostgreSQL runner) |
| **Playwright E2E Suite** | 23 specs | ~85 scenarios | 0 (Unexecuted) | Blocked | **BLOCKED** (Requires running Next.js web server) |

#### Investigation of the Single Unit Failure (`QA-LEAK-01`):
- `apps/web/src/test/saleDiscountDisabledRoute.test.ts`: Fails with an unmocked network attempt to `localhost:5432` because a newly introduced route test failed to import the central Prisma mock harness.
- This is an isolated unit test authoring defect, not an application code regression.

---

## 6. Statutory GST Compliance Governance Gate

### 6.1 Formal Governance Policy

> [!CAUTION]
> **STATUTORY COMPLIANCE WARNING**: Statutory GST tax calculations, invoice formatting, tax-inclusive backward deduction formulas, and apparel turnover thresholds are hereby **BLOCKED PENDING QUALIFIED CHARTERED ACCOUNTANT (CA) REVIEW**.
> Under no circumstances may software unit tests alone be treated as certification of statutory tax compliance.

### 6.2 Limitations of Automated Software Tests in Statutory Tax Domains

Software tests verify only that the code executes according to the developer's programmatic logic. They cannot certify:
1. Whether the statutory interpretation of the Central Goods and Services Tax Act, 2017 is legally sound.
2. Whether recent GST Council notifications or High Court/AAR rulings have superseded hardcoded rate slabs.
3. Whether invoice serial numbering and credit note formats will survive an audit by the Directorate General of GST Intelligence (DGGI).

### 6.3 Five Specific Legal Governance Gates Requiring Qualified CA Sign-Off

```mermaid
flowchart TD
    G1["Gate 1: Tax Valuation & Backward Deduction<br/>(Section 15, MRP-Inclusive Tax Extraction Formula)"]
    G2["Gate 2: Apparel Rate Thresholds<br/>(5% vs 12% vs 18% based on Sale Price / MRP)"]
    G3["Gate 3: Statutory Invoice Serial Numbering<br/>(Rule 46b: Multi-Series, Length <= 16, Gap Protocol)"]
    G4["Gate 4: Credit Note Tax Adjustments<br/>(Section 34: Return vs Exchange Tax Credit Reversal)"]
    G5["Gate 5: HSN Code Digit Mandates & E-Invoicing<br/>(4-digit vs 6-digit HSN by Turnover, IRN/QR Code)"]

    G1 --> SignOff["QUALIFIED CHARTERED ACCOUNTANT (CA) SIGN-OFF"]
    G2 --> SignOff
    G3 --> SignOff
    G4 --> SignOff
    G5 --> SignOff
    SignOff --> Release["Statutory Production Certification"]
```

1. **Gate 1 — Backward Deduction of Taxable Value from MRP (Section 15)**:
   - In retail apparel, garments are marked with tax-inclusive MRP. The codebase computes:
     $$\text{Taxable Value} = \text{Round}\left(\frac{\text{MRP} \times 100}{100 + \text{Rate}}\right)$$
   - *CA Sign-Off Required*: Confirm whether rounding to nearest rupee or paisa conforms to Section 170 of the CGST Act (rounding off of tax to nearest rupee) and whether cess applies to specific garment sub-categories.
2. **Gate 2 — Apparel Turnover & Price Slabs**:
   - The codebase implements a threshold where apparel priced $\le \text{Rs } 1,000$ attracts 5% GST, and apparel $> \text{Rs } 1,000$ attracts 12% GST.
   - *CA Sign-Off Required*: Confirm the current legal status under Notification No. 14/2021-CT(R) and subsequent amendments regarding the exact threshold applicability (based on sale value after discount vs printed MRP).
3. **Gate 3 — Statutory Invoice Serialization (Rule 46(b))**:
   - *CA Sign-Off Required*: Certify whether the proposed Till-Partitioned sequence format (`{STORE}-{TILL}-{SEQ}`) meets Rule 46(b) requirements for multiple series, and whether gaps generated during power failure / till crash are legally acceptable with an incident log.
4. **Gate 4 — Returns & Credit Notes (Section 34)**:
   - In `returnService.ts`, items are returned without original tax recalculation.
   - *CA Sign-Off Required*: Validate whether GST output liability can be adjusted on returns without issuing a formal GST Credit Note under Section 34(1) containing the original invoice reference number.
5. **Gate 5 — HSN Code Digit Requirements & B2B Invoicing**:
   - *CA Sign-Off Required*: Verify whether 4-digit HSN codes are sufficient for the retail business turnover (turnover up to Rs 5 Crore requires 4 digits; turnover above Rs 5 Crore requires 6 digits on B2B invoices).

---

## 7. Master Task Register Updates (Phase B / Phase C Execution Inventory)

The Master Task Register is updated with complete governance attributes for all active tasks, formally establishing ownership, independent reviewers, and gate approval criteria:

| Task ID | Domain | Priority | Owner | Dependencies | Deliverable | Acceptance Criteria | Independent Reviewer | Risk Level | Approval Required | Status |
| :---: | :--- | :---: | :---: | :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| **TSK-001** | Safety & Git Baseline | **CRITICAL** | AGENT 00 | None | `FINAL_REPOSITORY_RECONCILIATION.md` | Dual checkouts reconciled, 100% SHA parity verified | AGENT 06 | LOW | Approved | **VERIFIED** |
| **TSK-002** | Product Gap Audit | **HIGH** | AGENT 01 | TSK-001 | `PRODUCT-REQUIREMENTS-AND-GAP-REPORT.md` | 44 specs mapped to code, gaps tabulated | AGENT 00 | MEDIUM | Approved | **COMPLETE** |
| **TSK-003** | UI/UX & Flow Audit | **MEDIUM** | AGENT 02 | TSK-001 | `UI-IMPLEMENTATION-REPORT.md` | Screen audit, keyboard shortcuts, offline UX | AGENT 01 | MEDIUM | Approved | **COMPLETE** |
| **TSK-004** | Audit Engine Audit | **HIGH** | AGENT 03 | TSK-001 | `AUDIT-ENGINE-IMPLEMENTATION-REPORT.md` | Immutable ledger, SHA-256 chain spec | AGENT 07 | HIGH | Approved | **COMPLETE** |
| **TSK-005** | Backend API Audit | **HIGH** | AGENT 04 | TSK-001 | `BACKEND-API-ARCHITECTURE-REPORT.md` | Route validation, idempotency, BOLA | AGENT 09 | HIGH | Approved | **COMPLETE** |
| **TSK-006** | Database Architecture | **CRITICAL** | AGENT 05 | TSK-001 | `DATABASE-ENGINEERING-REVIEW.md` | Lock hierarchy, indexes, connection pools | AGENT 00 | CRITICAL | Approved | **COMPLETE** |
| **TSK-007** | Independent QA Baseline | **HIGH** | AGENT 06 | TSK-001 | `INDEPENDENT-QA-AND-CROSS-VERIFICATION-REPORT.md` | 1,385 unit tests certified passing | AGENT 00 | MEDIUM | Approved | **COMPLETE** |
| **TSK-008** | Security & RBAC | **CRITICAL** | AGENT 07 | TSK-001 | `SECURITY-ASSESSMENT-REPORT.md` | Auth bypass, IP spoofing, PII leaks | AGENT 00 | CRITICAL | Approved | **COMPLETE** |
| **TSK-009** | Performance & Scale | **HIGH** | AGENT 08 | TSK-001 | `PERFORMANCE-AND-SCALABILITY-REPORT.md` | Bottleneck analysis, outbox saturation | AGENT 05 | HIGH | Approved | **COMPLETE** |
| **TSK-010** | Code Quality Audit | **MEDIUM** | AGENT 09 | TSK-001 | `CODE-QUALITY-AND-ARCHITECTURE-REPORT.md` | Strict TypeScript, ESLint, dead code | AGENT 04 | LOW | Approved | **COMPLETE** |
| **TSK-011** | DevOps & Reliability | **MEDIUM** | AGENT 10 | TSK-001 | `DEVOPS-AND-RELIABILITY-REPORT.md` | Docker, health endpoints, env variables | AGENT 07 | MEDIUM | Approved | **COMPLETE** |
| **TSK-012** | Documentation Audit | **LOW** | AGENT 11 | TSK-001 | `DOCUMENTATION-UPDATE-REPORT.md` | 44 docs verified, ADR catalog | AGENT 01 | LOW | Approved | **COMPLETE** |
| **TSK-013A** | **CAP-01: Set-Based Stock Engine** | **CRITICAL** | AGENT 04 / 05 | TSK-006, TSK-007 | `apps/web/src/server/sales/saleService.ts` batch rewrite | $O(N) \to O(1)$ queries; variantId ASC sorting; zero-gap lock upsert; FIFO causation ID chain preserved; 100% unit tests pass | AGENT 06 / AGENT 00 | **HIGH** | **YES (Owner)** | **APPROVED_READY** |
| **TSK-013B** | **CAP-02: Bill Sequence Scalability** | **HIGH** | AGENT 05 / 04 | TSK-013A | `apps/web/src/server/sales/billNumber.ts` + migration | Store row write-lock eliminated; sequence scaling to 100+ stores & 10+ tills | AGENT 07 / AGENT 00 | **HIGH** | **YES (Owner + CA)** | **BLOCKED_GATE** |
| **TSK-016** | **Security: Sync Backdoor Removal** | **CRITICAL** | AGENT 04 / 07 | TSK-008 | `apps/web/src/app/api/v1/operations/start-sync/route.ts` | Remove `x-internal-sync: local-admin`; implement Bearer / HMAC service auth; test cases pass | AGENT 07 | **HIGH** | **YES (Owner)** | **READY_FOR_DEV** |
| **TSK-017** | **Outbox Standalone Worker** | **HIGH** | AGENT 10 / 04 | TSK-009, TSK-011 | `src/server/ops/outboxWorker.ts` standalone runner | Persistent worker with `SKIP LOCKED`, graceful shutdown, throughput > 50 events/s | AGENT 08 | **MEDIUM** | **YES (Owner)** | **READY_FOR_DEV** |
| **TSK-018** | **GST Statutory CA Review** | **CRITICAL** | External CA | None | Legal compliance certificate / tax memo | Formal CA sign-off on backward tax formula, apparel slabs, Rule 46(b) numbering | AGENT 00 | **CRITICAL** | **YES (Owner + CA)** | **BLOCKED_CA** |

---

## 8. Unresolved Owner Decisions Matrix

The following four foundational decisions are hereby presented to the **Project Owner** for explicit determination before Phase C implementation commences:

| Decision ID | Decision Title | Question for Project Owner | Recommended Option | Operational & Risk Impact |
| :---: | :--- | :--- | :--- | :--- |
| **DEC-01** | **CAP-01 Implementation Sign-Off** | Do you approve executing CAP-01 (Set-Based Stock Deduction & Reservation Engine) in Phase C? | **APPROVE (Recommended)** | Compresses 10-line checkout from 48 queries (~5,500ms) to 7 queries (<200ms). Eliminates multi-item cart deadlocks. Zero change to bill numbers or schema. |
| **DEC-02** | **CAP-02 Bill Numbering Architecture** | Which bill sequencing strategy should AMBURAX G-POS adopt for high-concurrency multi-till stores? | **Option A: Till-Partitioned (`ST01-T01-000001`)** | Completely eliminates store-level checkout serialization. Scales linearly across 10+ tills per store. Compliant with CGST Rule 46(b) multi-series authorization. |
| **DEC-03** | **Security Backdoor Remediation** | Do you approve removing `x-internal-sync: local-admin` and mandating authenticated machine service tokens (`INTERNAL_SERVICE_KEY`)? | **APPROVE (Recommended)** | Closes critical CVSS 9.8 authentication bypass. Any external script relying on the legacy header will be rejected with 401 until updated with the new service key. |
| **DEC-04** | **Transactional Outbox Deployment Topology** | Which hosting environment will run the persistent standalone Node.js Outbox Worker process? | **Standalone Container (AWS ECS Fargate or Docker on VM)** | Ensures reliable, unthrottled event synchronization to ERPNext/Shopify without serverless freeze hazards. |

---

## 9. Governance & Execution Sign-Off

```
[X] Architecture Contracts Reconciled & Deadlock Freedom Proven
[X] CAP-01 (Inventory Engine) and CAP-02 (Bill Sequencing) Decoupled
[X] Security Remediation Plan for Admin Backdoor Specified
[X] Outbox Worker Standalone Architecture Recommended
[X] QA Testing Taxonomy Clarified & 1,385 Unit Tests Certified
[X] Statutory GST Compliance Formally Blocked Pending CA Review
[X] Master Task Register and Blockers Register Updated

ALL PHASE B.1 DOCUMENTATION ARTIFACTS COMPLETE.
STOPPING EXECUTION. AWAITING OWNER DECISION ON DEC-01 THROUGH DEC-04.
```
