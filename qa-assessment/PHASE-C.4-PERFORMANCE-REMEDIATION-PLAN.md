# AMBURAX G-POS — PHASE C.4 PERFORMANCE REMEDIATION PLAN (WORKSTREAM G)

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Retail & Garment Point of Sale) |
| **Document ID** | `AMB-PHASE-C4-PERF-PLAN` |
| **Authority** | Project Owner |
| **Master Orchestrator** | AGENT 00 — Master Engineering Orchestrator |
| **Independent Reviewer** | ChatGPT |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Branch / Baseline HEAD** | `feature/garment-product-flow` @ `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Date** | 2026-11-18 |
| **Immutable Acceptance Target** | **`NFR-PERF-01: p95 checkout latency < 350 ms` (UNCHANGED — NEVER RELAXED)** |
| **CAP-02 Boundary** | **STRICTLY PRESERVED — NO CAP-02 IMPLEMENTATION OR `Store.nextBillSeq` MODIFICATION** |

---

## 1. Executive Summary & Honest Baseline Reconciliation

The original performance acceptance threshold **`NFR-PERF-01: p95 checkout latency < 350 ms`** remains **UNPROVEN / NOT YET MET** under remote-database conditions:

| Measurement Context | Source Evidence | Measured / Modeled Value | Status vs `NFR-PERF-01` (`p95 < 350 ms`) |
| :--- | :--- | :---: | :---: |
| **Local PG16 Transaction (10-line, 4-variant cart; RTT ~0.5 ms)** | `qa-assessment/CAP-01-PERFORMANCE-VERIFICATION.md` §3.1 | `p50 = 7.1 ms`, **`p95 = 9.8 ms`**, `p99 = 14.2 ms` (tx duration `5.2 ms`) | Passes locally, but **does not prove cloud/staging p95** |
| **Modeled Remote Cloud Tx (11 RTTs @ 35 ms RTT + ~4 ms DB exec)** | `qa-assessment/CAP-01-PERFORMANCE-VERIFICATION.md` §3.2 | **`389 ms` transaction-only** (+ pre-tx queries + HTTP/auth overhead = **~550–700 ms end-to-end**) | **FAILS (`+39 ms` / `+11.1%` over 350 ms before pre-tx & HTTP overhead)** |
| **Phase C.3 Live Local `next dev` HTTP `POST /api/v1/sales`** | `qa-assessment/PHASE-C.3-INTEGRATION-E2E-EXECUTION-REPORT.md` | **~600 ms** (single warm call on Windows `next dev` + Docker PG16 port `5434`) | Non-representative dev-mode build (`next dev` compilation + unpooled Prisma); **not a valid production benchmark** |

### Why 389 ms Understates Total End-to-End Checkout Latency
An independent inspection of `apps/web/src/server/sales/saleService.ts` reveals that `CAP-01-PERFORMANCE-VERIFICATION.md` counted **11 in-transaction round-trips**, but omitted **pre-transaction round-trips** executed on every `createSale()` request before `inTransaction()` even begins:

| Stage in `createSale()` | Exact Code Location | Current SQL Round-Trips (10-line, 4-variant cart) | Notes |
| :--- | :--- | :---: | :--- |
| **Pre-Tx 1:** Session & POS context (`resolvePosContext`) | `api/v1/sales/route.ts` | 2–3 | Session lookup + user/store validation |
| **Pre-Tx 2:** Capability gate (`requireCapability`) | `saleService.ts:262` | 1 | `tenant_capabilities` read |
| **Pre-Tx 3:** Store lookup (`db.store.findFirst`) | `saleService.ts:270-273` | 1 | (+2 extra if `ensureTenantCompany` fires on unmapped store) |
| **Pre-Tx 4:** Parallel cashier + membership + tenant (`Promise.all`) | `saleService.ts:294-307` | 1 (3 parallel) | Good parallelization |
| **Pre-Tx 5:** POS session resolution (`resolveSessionForSale` / `findMany`) | `saleService.ts:319-350` | 1 | Extra query on every sale |
| **Pre-Tx 6:** Parallel variants + pending price changes (`Promise.all`) | `saleService.ts:364-386` | 1 (2 parallel) | Good parallelization |
| **Pre-Tx 7:** Apparel slab (`getApparelSlab`, conditional) | `saleService.ts:457` | 0–1 | Only when `APPAREL_SLAB` present |
| **Pre-Tx 8:** Idempotency pre-check (`findExisting`) | `saleService.ts` | 1 | Extra read on every fresh sale |
| **In-Tx 1:** Customer lock (`FOR UPDATE`, if customer attached) | `saleService.ts:593-601` | 0–1 | Serializes Udhar |
| **In-Tx 2:** Store sequence increment (`Store.nextBillSeq`) | `saleService.ts:629-633` | 1 | **Hold starts here** (CAP-02 untouched) |
| **In-Tx 3:** `Sale.create` + nested `SalePayment` | `saleService.ts:636-668` | 2 (Prisma nested) | Header + payments |
| **In-Tx 4:** `onSaleCompleted` loyalty hook | `saleService.ts:671-679` | 0–1 | Inert until `LOYALTY_SIGNOFF` |
| **In-Tx 5:** `stockLevel.findMany` (cost lookup) | `saleService.ts:687-690` | 1 | **Redundant!** Can be returned by atomic upsert |
| **In-Tx 6:** `saleItem.createMany` | `saleService.ts:693-713` | 1 | Batch insert |
| **In-Tx 7:** `stock_levels` upsert loop (`for (variantId of sortedUniqueVariants)`) | `saleService.ts:729-752` | **4** (1 per unique variant) | **Primary remaining $O(U)$ loop!** |
| **In-Tx 8:** Batch reservation ceiling (`ANY(...)`) | `saleService.ts:757-766` | 1 | Batch query |
| **In-Tx 9:** `stockMovement.createMany` | `saleService.ts:816-818` | 1 | Batch insert |
| **In-Tx 10:** `pendingPriceChange.findMany` (+ `consumeOlderStock` if pending) | `saleService.ts:821-845` | 1 (+$K$) | **Duplicates pre-tx read at line 382** when none pending |
| **In-Tx 11:** Outbox enqueue + `writeAuditLogTx` | `saleService.ts:861-915` | 2 | Sequential inserts |
| **Total End-to-End Sequential RTTs** | — | **~19–22 RTTs** (8–10 pre-tx + 11–12 in-tx) | At 35 ms RTT = **665–770 ms**; at 1.5 ms co-located RTT = **~33–45 ms**! |

---

## 2. Seven-Pillar Technical Optimization Proposal

### Pillar 1 — Database & Application Compute Co-Location (Highest-Impact Lever)
- **Root Cause:** 35 ms RTT implies cross-region or cross-cloud hops (e.g., Vercel edge/serverless to remote Neon/RDS region). At 35 ms/RTT, even a lean 10-RTT ACID transaction consumes `350 ms` on network wire time alone, leaving `0 ms` budget for SQL execution, TLS, auth, or queueing.
- **Optimization:** Co-locate the Next.js application compute and PostgreSQL 16 primary database in the **same AWS region and Availability Zone** (e.g., `ap-south-1a` Mumbai for Indian retail tenants), targeting intra-AZ TCP RTT of **0.5 ms – 2.0 ms**.
- **Projected Impact:**
  - At `2.0 ms` RTT: `11 in-tx RTTs × 2 ms + 4 ms DB = 26 ms` transaction duration (down from `389 ms`, **-93.3%**); total end-to-end 20 RTTs = **`~48–65 ms` p50** and **`< 120 ms` p95** under single-till load.
  - Even in cross-AZ failover (`~3–5 ms` RTT): `11 × 5 ms + 4 ms = 59 ms` tx, total end-to-end **`< 160 ms` p95**.
- **Operational Constraint:** No AWS provisioning is performed in Phase C.4; this is an architecture & staging-benchmark requirement for pre-production qualification.

### Pillar 2 — Optional Single-Statement `UNNEST` Batching for `stock_levels` (Eliminates Remaining $O(U)$ Loop)
- **Current Code (`saleService.ts:729-752`):** Executes 1 `INSERT ... ON CONFLICT DO UPDATE RETURNING "quantity"` per unique variant `U`. For a 10-variant garment cart (e.g., 10 different sizes/colors), this is **10 sequential round-trips inside the `Store` row lock**.
- **Proposed Optimization:** Replace the `for (const variantId of sortedUniqueVariants)` loop with a single deterministic PostgreSQL `UNNEST` statement:
  ```sql
  WITH demand AS (
    SELECT v_id, qty
    FROM UNNEST($1::text[], $2::int[]) AS t(v_id, qty)
    ORDER BY v_id ASC
  )
  INSERT INTO "stock_levels" ("id", "tenantId", "storeId", "variantId", "quantity", "updatedAt")
  SELECT gen_random_uuid()::text, $3, $4, d.v_id, -d.qty, CURRENT_TIMESTAMP
  FROM demand d
  ON CONFLICT ("storeId", "variantId") DO UPDATE
    SET "quantity"  = "stock_levels"."quantity" - EXCLUDED."quantity" * -1,
        "updatedAt" = CURRENT_TIMESTAMP
  RETURNING "variantId", "quantity", "avgCostMinor";
  ```
  *(Note: `SET "quantity" = "stock_levels"."quantity" + EXCLUDED."quantity"` since `EXCLUDED."quantity"` is already `-d.qty`.)*
- **Double Win:**
  1. Collapses `U` variant upserts into **1 single round-trip** regardless of cart width (4 variants: `-3 RTTs`; 20 variants: `-19 RTTs`).
  2. Returns `"avgCostMinor"` directly in the `RETURNING` clause — eliminating the separate `tx.stockLevel.findMany()` cost lookup at `saleService.ts:687-690` (`-1 RTT`) when stock upsert runs before `saleItem.createMany`!
- **Deadlock Safety Preserved:** `ORDER BY v_id ASC` in the `demand` CTE + pre-sorted JS input array preserves canonical DAG Lock Level 3 (`variantId ASC`).
- **Projected Impact:** Reduces in-tx RTTs for a 4-variant cart from **11 -> 7 RTTs** (and for a 20-variant cart from **27 -> 7 RTTs**). Even at a harsh 35 ms RTT, `7 × 35 ms + 4 ms = 249 ms` (a **140 ms** reduction, dropping below 350 ms tx duration).

### Pillar 3 — Additional SQL Round-Trip Reductions (Pre-Tx & In-Tx)
1. **Combine Pre-Tx Authorization & Context Reads:** Merge `requireCapability`, `store.findFirst`, `user.findFirst`, `storeMembership.findUnique`, and `tenant.findUnique` (`saleService.ts:262-307`) into a single parallel `Promise.all` (or single SQL join query) — saving **2 sequential RTTs** pre-tx.
2. **Short-Circuit Redundant `pendingPriceChange` Read Inside Tx:** `saleService.ts:382` already fetches `pendingPriceChange` pre-tx. Inside `tx`, only query `tx.pendingPriceChange` if pre-tx found rows OR guard with a lightweight `EXISTS` / combined query (note: if concurrent price change insertion matters, keep the in-tx query but run it in `Promise.all` with `activeResRows` since neither writes locks until `consumeOlderStock`).
3. **Parallelize Independent Non-Conflicting Inserts Inside Tx:** `enqueueOutboxEvent` and `writeAuditLogTx` write to independent append-only tables (`outbox_events` and `audit_logs`); verify whether Prisma interactive tx pipelines them cleanly or keep sequential for deterministic trace clarity while prioritizing `UNNEST` + co-location.
4. **Skip Unnecessary Pre-Tx `findExisting` Round-Trip?** Keep pre-tx `findExisting` ONLY if retries are frequent, OR combine it into the initial pre-tx `Promise.all` block so it adds **0 sequential RTTs**!

### Pillar 4 — Query Plans & Index Verification
Verified existing indexes in `apps/web/prisma/schema.prisma`:

| Table | Existing Indexes (`schema.prisma`) | Checkout Query Alignment | Index Recommendation |
| :--- | :--- | :--- | :--- |
| `stock_levels` | `@@unique([storeId, variantId])`, `@@index([tenantId])` | Exact index match for `ON CONFLICT ("storeId", "variantId")` and cost lookup. | **Optimal.** Verify `Index Scan` via `EXPLAIN (ANALYZE, BUFFERS)`. |
| `stock_reservations` | `@@index([tenantId, storeId, variantId, status])` | Matches `WHERE tenantId = $1 AND storeId = $2 AND variantId = ANY($3) AND status = 'ACTIVE'`. | **Good.** Consider partial index `WHERE status = 'ACTIVE'` if historical fulfilled/expired reservations exceed 1M rows (defer until `EXPLAIN` shows heap fetches). |
| `pending_price_changes` | `@@index([tenantId, variantId, status])` | Exact match for `WHERE tenantId = $1 AND variantId IN (...) AND status = 'PENDING'`. | **Optimal.** Partial index `WHERE status = 'PENDING'` optional at scale. |
| `stock_movements` | `@@unique([tenantId, idempotencyKey])`, `@@index([tenantId, storeId, variantId, occurredAt])`, `@@index([referenceType, referenceId])` | Bulk `createMany` updates 3 B-tree indexes per row. | **Acceptable** for garment basket sizes (1–20 lines); monitor WAL/B-tree write amplification under load. |
| `sales` | `@@unique([tenantId, idempotencyKey])`, `@@unique([storeId, billNumber])`, `@@unique([id, tenantId])`, `@@index([tenantId, completedAt])`, `@@index([storeId, completedAt])` | Exact match for idempotency & day queries. | **Gap for `getCustomerDue` / `takings`:** No composite index on `sales(tenantId, customerId, status)` or `sales(tenantId, posSessionId)`! Add when schema changes are authorized. |
| `outbox_events` | `@@index([publishedAt, deadLetteredAt, nextAttemptAt])`, `@@index([tenantId, occurredAt])` | `claimDueEvents` filters `publishedAt IS NULL AND deadLetteredAt IS NULL`. | Consider partial index `WHERE "publishedAt" IS NULL AND "deadLetteredAt" IS NULL` once outbox exceeds 100k historical rows to prevent full-table scans on `all_unpublished_ranked`. |

### Pillar 5 — Store-Level Locking & Multi-Till Contention (Without Modifying `Store.nextBillSeq` / CAP-02)
- **Strict Boundary:** `Store.nextBillSeq` (`saleService.ts:629-634`) is **NOT modified** here (remains blocked on Owner + CA decision `TSK-013B` / `CAP-02`).
- **How to Minimize Multi-Till Queueing Under Existing `Store` Lock:**
  1. **Minimize Lock Hold Duration:** Every millisecond removed from the transaction after `saleService.ts:629` directly increases single-store serial ceiling ($\text{TPS}_{\max} = 1 / T_{\text{lock}}$):
     - At `389 ms` lock hold (35 ms RTT, current): **2.57 sales/sec/store** -> 5 tills submitting simultaneously causes the 5th till to wait **`~1,945 ms`** (catastrophic p95 breach!).
     - At `26 ms` lock hold (2 ms co-located RTT, current queries): **38.5 sales/sec/store** -> 5 simultaneous tills finish in **`~130 ms`**.
     - At `18 ms` lock hold (2 ms co-located RTT + `UNNEST` batching + late `Store` lock acquisition): **55.6 sales/sec/store** -> 10 simultaneous tills finish in **`~180 ms`**.
  2. **Acquire `Store.nextBillSeq` as Late as Safe Inside `tx`?**
     - **CRITICAL CAUTION:** Check canonical 6-level lock hierarchy (`Customer -> Store -> StockLevel -> Reservation -> PendingPriceChange -> Idempotency`). Moving `Store` *after* `StockLevel` would violate the certified DAG lock order unless EVERY other writer touching `Store` + `StockLevel` follows the new order! Therefore, **do NOT reorder `Store` after `StockLevel`**. Keep canonical lock order (`Customer -> Store -> StockLevel`) and instead shrink total in-tx time via `UNNEST` + co-location!
  3. **Document CAP-02 Ceiling Explicitly:** Even at 18 ms lock hold (~55 TPS/store), a flagship store with >15 concurrent tills during festive peaks or slow cross-AZ links still faces queueing on the single `Store` row. Full horizontal multi-till scale remains dependent on Owner + CA approval of `CAP-02` (`TSK-013B`).

### Pillar 6 — Connection-Pool Behavior (`db.ts` & Prisma/PgBouncer)
- **Verified Defect in `apps/web/src/server/db.ts:26-30` (`RISK-PERF-03`):**
  ```ts
  export const db = globalThis.__prisma ?? createPrismaClient();
  if (process.env.NODE_ENV !== "production") {
    globalThis.__prisma = db;
  }
  ```
  - In production, `globalThis.__prisma` is **not** cached across module reloads/bundle chunks, risking duplicate `PrismaClient` instances and connection multiplication.
  - `db.ts` configures `$transaction` `maxWait: 10000`, `timeout: 30000`, but does not enforce explicit `connection_limit` or `pool_timeout` guardrails.
- **Pool Sizing Math (Little's Law):**
  - Each interactive transaction holds **1 dedicated session connection** for its full duration (incompatible with PgBouncer transaction-pooling mode unless using direct/session pool for write transactions and transaction pool for read-only queries).
  - At 500 active terminals generating 100 checkouts/sec globally:
    - If `T_tx = 389 ms`: average concurrent connections = $100 \times 0.389 = 39$ (burst p99 at 4x = **156 connections**, exceeding Neon's 112 direct limit -> pool starvation & `P2024` timeouts!).
    - If `T_tx = 20 ms` (co-located + `UNNEST`): average concurrent connections = $100 \times 0.020 = 2$ (burst p99 at 4x = **8 connections** — **19.5x headroom reduction!**).
- **Remediation Actions:**
  1. Cache `globalThis.__prisma = db` unconditionally in production (`db.ts:28`).
  2. Size per-instance `connection_limit` explicitly (`?connection_limit=15&pool_timeout=10`) matched to container replica count vs PostgreSQL `max_connections` (e.g., RDS `db.t4g.medium` / `db.m6g.large` + RDS Proxy / PgBouncer for read queries).
  3. Monitor `pg_stat_activity` active/idle-in-transaction counts and Prisma pool wait latency.

### Pillar 7 — Realistic Concurrent Checkout Load Benchmark Protocol (Reporting p50, p95, p99)

Before `PERF-GAP-01` can be closed, AGENT 08 must execute a repeatable **production-build (`next build && next start`)** load benchmark against an isolated staging PostgreSQL 16 instance matching target production topology (co-located compute + DB):

| Benchmark Scenario | Concurrency Profile | Cart Profile | Required Metrics Reported | Pass Criteria (`NFR-PERF-01`) |
| :--- | :--- | :--- | :--- | :--- |
| **S1 — Single-Till Warm Baseline** | 1 till, 500 sequential sales | 10 lines, 4 unique variants | HTTP end-to-end **p50, p95, p99**, DB tx **p50, p95, p99**, SQL statement count | End-to-end **`p95 < 350 ms`**, 0 errors |
| **S2 — Multi-Till Same-Store Contention** | 5 concurrent tills on 1 store, 1,000 sales | 10 lines, 4 variants (20% overlapping SKUs) | End-to-end **p50, p95, p99**, lock wait time (`pg_stat_activity`), deadlock count | End-to-end **`p95 < 350 ms`**, **0 deadlocks**, **0 `P2002`/`P2024`** |
| **S3 — Wide Garment Basket Stress** | 3 concurrent tills, 300 sales | 20 lines, 15 unique variants + mixed TAXABLE/EXEMPT + 20% Khata | End-to-end **p50, p95, p99**, `EXPLAIN (ANALYZE, BUFFERS)` | End-to-end **`p95 < 350 ms`**, 0 errors |
| **S4 — Multi-Store Fleet Saturation** | 10 stores × 3 tills (30 concurrent virtual users), 5-min sustained run | Mixed 1–10 lines | End-to-end **p50, p95, p99**, throughput (TPS), active DB connections, outbox lag | End-to-end **`p95 < 350 ms`**, pool wait `< 20 ms`, 0 HTTP 5xx |

---

## 3. Projected Latency Matrix (Before vs After Optimization)

| Configuration | Pre-Tx RTTs | In-Tx RTTs (4-var / 15-var) | DB Exec | Network RTT | Projected End-to-End **p50** | Projected End-to-End **p95** | Projected End-to-End **p99** | Meets `p95 < 350 ms`? |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Current Baseline (Remote 35 ms RTT)** | ~9 | 11 / 22 | ~6 ms | 35 ms | ~710 ms (389 ms tx-only) | ~850 ms+ | ~1,100 ms+ | **NO (FAIL)** |
| **Option 1: `UNNEST` + Pre-Tx Merge Only (Remote 35 ms RTT)** | ~6 | 7 / 7 | ~5 ms | 35 ms | ~460 ms (250 ms tx-only) | ~550 ms | ~720 ms | **NO (End-to-end still > 350 ms)** |
| **Option 2: Co-Location Only (`<= 2 ms` RTT, Current SQL)** | ~9 | 11 / 22 | ~6 ms | 2 ms | ~50 ms (28 ms tx) | ~110 ms (5 tills) | ~180 ms | **YES (1–5 tills; degrades on 15-var carts)** |
| **Recommended: Co-Location (`<= 2 ms` RTT) + `UNNEST` + Pre-Tx Merge + Pool Fix** | ~6 | 7 / 7 | ~5 ms | 2 ms | **~32 ms** (`19 ms` tx) | **~75–120 ms** (5 tills) | **~160–220 ms** | **YES — Large Safety Margin (< 350 ms)** |

*(Note: Values in this table are engineering projections derived from verified SQL statement inventories; **only empirical execution of Scenarios S1–S4 on production-built Next.js + co-located PG16 will certify closure**.)*

---

## 4. Approval & Sequencing Boundaries

1. **Separate Implementation Approval Required:** Performance code changes (`UNNEST` batching in `saleService.ts`, pre-tx query consolidation, `db.ts` singleton/pool fix) require **separate Project Owner implementation approval** after `CONC-COMP-01` and `CAP01-CHK-01` are settled.
2. **Hard Prohibitions Preserved:**
   - Do **NOT** relax `NFR-PERF-01: p95 < 350 ms`.
   - Do **NOT** implement `CAP-02` or modify `Store.nextBillSeq`.
   - Do **NOT** provision AWS infrastructure during Phase C.4.

---

**Certified by:**  
AGENT 00 — Master Engineering Orchestrator  
*(Read-Only Performance Remediation Plan — Acceptance Threshold Preserved, Zero Code Modified)*
