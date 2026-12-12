# AMBURAX G-POS — Database Capacity & Transaction Workload Model

**Report ID:** AMB-CAP-001  
**Version:** 0.1 — preliminary, evidence-based model  
**Date:** 2026-11-14  
**Repository:** `amburax/G-POS`  
**Branch inspected:** `feature/garment-product-flow`  
**Inspection mode:** Read-only public source inspection; no database connection, benchmark execution, source modifications, or infrastructure provisioning.

> **Status:** Planning model, not a production sizing sign-off. Bills per till/day and items per bill are still unknown. Scenario inputs below are explicit hypotheses for load testing, not measured merchant behaviour.

## 1. Executive summary

The currently agreed planning target is at least **100 stores × 10 tills/store = 1,000 registered tills** in the first year. The platform is expected to support continued store billing during internet outages, followed by synchronization.

Three workload scenarios are used because real store transaction telemetry does not yet exist:

- Conservative: 50 bills/till/day × 5 lines/bill.
- Expected planning: 100 bills/till/day × 10 lines/bill.
- High-load: 200 bills/till/day × 20 lines/bill.

The expected planning scenario produces **100,000 bills/day**, **1,000,000 sale lines/day**, and approximately **2.4 million baseline inserted records/day** under the simplified cash-sale row model in Section 4. These volumes are not a database-size estimate; row widths, indexes, TOAST, bloat, retention, Khata/loyalty effects, returns and other workflows have not been measured.

The public source inspection surfaced two especially important capacity risks:

1. `createSale` performs reservation checks and stock movement writes sequentially for every sale line. At the expected 5× peak assumption, 115.7 sale lines/second pass through this loop. The reviewed code implies at least three database statement-level operations per line in the common path, before additional price-change work. This is a benchmark target, not a measured throughput result.
2. The outbox worker defaults to a 20-event batch and a 5-second idle interval; the dispatcher publishes each row serially. Under ideal zero-latency conditions that implies a theoretical ceiling below 4 events/second per worker loop. Actual throughput will be lower and depends on ERP response time. A single large tenant could therefore accumulate events at the expected peak rate unless the worker configuration/processing model is improved and verified.

Do not choose an RDS instance size from these calculations alone. First measure the real sale transaction on a representative PostgreSQL 16 staging database, then use table sizes, query plans, connection metrics and load tests to compare database classes.

## 2. Confirmed operating assumptions

| Input | Current planning value | Status |
|---|---:|---|
| Stores | 100+ | User-confirmed target |
| Tills per store | 10+ | User-confirmed target |
| Registered tills used for this model | 1,000 | Derived minimum |
| Bills per till/day | Unknown | Scenario input required |
| Items/lines per bill | Unknown | Scenario input required |
| Operating day | 12 hours | Modelling assumption |
| Peak multiplier | 5× average rate | Test assumption, not measured |
| Stress multiplier | 10× average rate | Test assumption, not measured |
| Annual operating days | 365 | Modelling assumption |
| Tenant distribution | Unknown | Must test one 100-store tenant and many smaller tenants |

A registered terminal, connected terminal session and active checkout are different capacity measures. Test 1,000 connected terminal sessions separately from transaction concurrency.

## 3. Workload scenarios

Formulas:

```text
registered_tills = stores × tills_per_store
bills_per_day = registered_tills × bills_per_till_per_day
sale_lines_per_day = bills_per_day × average_lines_per_bill
average_bills_per_second = bills_per_day ÷ (12 × 60 × 60)
peak_bills_per_second = average_bills_per_second × 5
stress_bills_per_second = average_bills_per_second × 10
```

| Metric | Conservative | Expected planning | High-load |
|---|---:|---:|---:|
| Bills/till/day | 50 | 100 | 200 |
| Average lines/bill | 5 | 10 | 20 |
| Bills/day | 50,000 | 100,000 | 200,000 |
| Sale lines/day | 250,000 | 1,000,000 | 4,000,000 |
| Average bills/second over 12h | 1.16 | 2.31 | 4.63 |
| 5× peak bills/second | 5.79 | 11.57 | 23.15 |
| 10× stress bills/second | 11.57 | 23.15 | 46.30 |
| 5× peak sale lines/second | 28.94 | 115.74 | 462.96 |
| 10× stress sale lines/second | 57.87 | 231.48 | 925.93 |

The 5× and 10× figures are proposed test loads. Replace them with observed 5-minute peak traffic once demo-store telemetry exists.

## 4. Observed sale-path persistence model

### 4.1 Source evidence

The inspected `apps/web/src/server/sales/saleService.ts` shows the following common sale path:

1. Idempotency lookup by `(tenantId, idempotencyKey)` before the transaction.
2. Store bill sequence increment inside the transaction (`Store.nextBillSeq`).
3. `Sale` creation, including nested `SalePayment` rows.
4. `SaleItem.createMany` with one row per computed sale line.
5. A sequential loop over sale lines: `assertSellable`, then `applyStockMovement`.
6. `applyStockMovement` upserts the `StockLevel` projection and inserts a `StockMovement` row.
7. One `SaleCompleted` outbox event is enqueued in the same transaction.
8. One `AuditLog` record is written after the sale transaction commits.

Relevant source locations:

- [saleService.ts — idempotency and transaction wrapper](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/sales/saleService.ts#L215-L226)
- [saleService.ts — bill sequence and Sale/Payment creation](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/sales/saleService.ts#L619-L660)
- [saleService.ts — SaleItem writes and per-line stock loop](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/sales/saleService.ts#L673-L729)
- [saleService.ts — transactional OutboxEvent and post-commit AuditLog](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/sales/saleService.ts#L745-L793)
- [stockLedger.ts — atomic StockLevel upsert and StockMovement insert](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/inventory/stockLedger.ts#L114-L200)
- [saleTotals.ts — maximum lines per sale](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/sales/saleTotals.ts#L48-L50)

### 4.2 Baseline inserted-row formula

For a simplified cash sale with one payment record and no Khata/loyalty side effects:

```text
inserted rows per sale =
  1 Sale header
+ N SaleItem rows
+ P SalePayment rows
+ N StockMovement rows
+ 1 OutboxEvent
+ 1 AuditLog

= 3 + 2N + P
```

Where `N` is sale lines and `P` is payment/tender rows. For the baseline model, `P = 1`, so rows per sale = `4 + 2N`.

This is a simplified INSERT-row model, not a full SQL statement count or physical I/O estimate. `StockLevel` is normally an UPDATE/upsert of a projection row rather than a new row per sale line. Khata credit, loyalty entries if activated, additional payment tenders, returns, price-change records, reservations and other workflows are excluded. The AuditLog write is outside the sale transaction and can fail independently from the committed sale.

| Row category/day | Conservative | Expected planning | High-load |
|---|---:|---:|---:|
| Sale headers | 50,000 | 100,000 | 200,000 |
| SaleItem rows | 250,000 | 1,000,000 | 4,000,000 |
| StockMovement rows | 250,000 | 1,000,000 | 4,000,000 |
| SalePayment rows (one per sale assumed) | 50,000 | 100,000 | 200,000 |
| OutboxEvent rows | 50,000 | 100,000 | 200,000 |
| AuditLog rows (one per sale assumed) | 50,000 | 100,000 | 200,000 |
| **Total simplified inserted rows/day** | **700,000** | **2,400,000** | **8,800,000** |
| **Total simplified inserted rows/year** | **255,500,000** | **876,000,000** | **3,212,000,000** |

### 4.3 Estimated row insertion throughput

| Metric | Conservative | Expected planning | High-load |
|---|---:|---:|---:|
| Average simplified inserted rows/second | 16.20 | 55.56 | 203.70 |
| 5× peak simplified inserted rows/second | 81.02 | 277.78 | 1,018.52 |
| 10× stress simplified inserted rows/second | 162.04 | 555.56 | 2,037.04 |

These rates count logical inserted rows only. They do not equal PostgreSQL WAL bytes, disk IOPS, SQL statements, network round trips or CPU consumption.

## 5. Code-level capacity risks and observations

### CAP-01 — Per-sale-line sequential database work

**Severity:** High — requires benchmark before optimisation.  

`createSale` awaits `assertSellable` and `applyStockMovement` inside a `for` loop for each line. `assertSellable` executes an `activeReserved` aggregate query; `applyStockMovement` runs an atomic `stock_levels` upsert and inserts a `stock_movements` row. Negative movements also call the pending-price-change consumption path.

For the common path, this is at least three statement-level DB operations per sale line, with additional operations possible. At the expected 5× peak of 115.74 lines/second, this implies approximately 347 line-related statement operations/second, before the sale header, payment, SaleItem bulk insert, bill sequence, outbox, audit and any other domain work. This is derived from source structure, not a measured query count.

**Action:** Add instrumentation around per-line reservation check, StockLevel upsert, StockMovement insert and price-change consumption. Benchmark 5/10/20/50/200-line sales. Only consider batching/set-based changes after proving concurrency, idempotency, reservation and ledger invariants remain intact.

### CAP-02 — Per-store bill counter row lock

**Severity:** Medium/High depending on hot-store concentration.  

The sale path increments `Store.nextBillSeq` inside the transaction. The schema comments state this takes the store row lock to serialize bill numbers. This protects unique store bill numbers but means all tills of one store contend on the same store counter row. A chain with highly uneven traffic may create a hot row.

**Action:** Benchmark one store with 10+ concurrently active tills, then compare with 100 stores evenly distributed and with one heavily skewed store. Do not change numbering semantics without business, statutory and offline-sequence review.

### CAP-03 — Outbox per-tenant throughput ceiling under defaults

**Severity:** High for a high-volume tenant; must be benchmarked.  

Observed defaults and behaviour:

- `DEFAULT_IDLE_INTERVAL_MS = 5,000` in `outboxRunner.ts`.
- `claimDueEvents` defaults to a batch size of 20.
- `dispatchOutboxOnce` loops through claimed rows and awaits each publish sequentially.
- The claim query ranks unpublished events per tenant and blocks later events behind an earlier not-yet-due event to preserve tenant ordering.
- The sale path enqueues one `SaleCompleted` event per sale.

Under ideal zero-publish-latency conditions, one default worker loop has a theoretical upper ceiling below 20/5 = 4 events/second. Actual throughput is lower because each event is published and marked individually, then the worker waits. Same-tenant concurrency may not multiply throughput because the ordered claim logic intentionally blocks later events behind the earliest waiting event.

Expected planning workload for one tenant containing all stores is 2.31 sale events/second on average, 11.57/second at the 5× peak and 23.15/second at the 10× stress level. Additional product, stock, customer and payment events add to this. A single-tenant chain may therefore accumulate a backlog under peak load with default worker settings.

**Action:** Benchmark outbox production and delivery for (a) one tenant with 100 stores, (b) ten tenants with ten stores each, and (c) 100 tenants with one store each. Capture event age, pending rows, oldest pending event, published/sec, failure rate and dead-letter rate. Evaluate configurable batch size, idle delay and bounded parallelism while preserving required per-tenant ordering and downstream idempotency.

Sources:

- [outboxRunner.ts — five-second idle interval and runner defaults](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/events/outboxRunner.ts#L28-L57)
- [outboxDispatcher.ts — default batch size and tenant-ordered claim](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/events/outboxDispatcher.ts#L103-L183)
- [outboxDispatcher.ts — sequential publish loop](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/events/outboxDispatcher.ts#L226-L287)

### CAP-04 — Offline engine / gateway not yet proven by this inspection

**Severity:** Launch-critical for the agreed offline billing requirement.  

The schema has a `PosDevice` identity, pairing and device-secret model. Its own comments state that online/offline heartbeat and sync-state belong to a future offline engine and are not represented by the device table. This source inspection did not verify a complete local store gateway, local database, durable offline sale queue, acknowledgement protocol or recovery workflow.

**Action:** Conduct a dedicated source-code audit of service worker, browser persistence, device authentication, local gateway, local stock authority, sync acknowledgements and reconnect conflict handling. Do not count PWA caching alone as offline transaction support.

### CAP-05 — Inventory authority must be described precisely

**Severity:** High for offline/multi-store architecture decisions.  

The current schema and sale path describe `StockLevel` as an operational projection and the stock movements as an AMBURAX-side operational history. They explicitly state ERPNext owns the authoritative stock ledger. This differs from describing AMBURAX's local stock projection as the final accounting inventory authority.

**Action:** Decide and document how store-local offline quantities are allocated, decremented, reconciled and corrected against ERPNext. Ensure a disconnected store cannot assume it has current company-wide availability.

### CAP-06 — ERPNext adapter code exists, but live connection is not verified

**Severity:** Launch-critical dependency; runtime status unverified.  

The branch contains `ErpOutboxPublisher`, `ErpSaleAdapter` and an `OUTBOX_TRANSPORT=erpnext` selection path. However, comments in `Sale` and `saleService.ts` describe ERPNext as not connected / no adapter, while adapter source is present. The root `.env.example` inspected here contains only local PostgreSQL settings, not a verified production outbox configuration. A public source inspection cannot establish that tenant credentials, ERP sites, company/warehouse mappings, the running worker and production transport are correctly configured.

**Action:** Reconcile stale comments and prove a real staging ERPNext round-trip with idempotent sale posting, retries, reconciliation and failure handling. Do not classify the integration as production-verified from the existence of adapter classes alone.

### CAP-07 — Payment semantics matter to offline risk

**Severity:** High for any offline UPI/card sales policy.  

The sale/payment schema documents that no payment gateway is integrated and that UPI/card references are operator-entered; payment confirmation is operator-driven. Offline policy must not equate an entered reference with independently verified payment settlement.

**Action:** Obtain payment-provider integration and offline authorisation requirements before allowing offline UPI/card transactions.

## 6. Existing schema/index evidence to include in query-plan review

The current schema already includes useful scoped indexes:

- `sales`: unique `(tenantId, idempotencyKey)`, unique `(storeId, billNumber)`, indexes `(tenantId, completedAt)` and `(storeId, completedAt)`.
- `sale_items`: indexes `(tenantId, saleId)`, `(saleId)` and `(variantId)`.
- `stock_movements`: unique `(tenantId, idempotencyKey)`, index `(tenantId, storeId, variantId, occurredAt)`, and index `(referenceType, referenceId)`.
- `outbox_events`: index `(publishedAt, deadLetteredAt, nextAttemptAt)` and `(tenantId, occurredAt)`.
- `stock_levels`: unique `(storeId, variantId)`.

These indexes are evidence of design, not proof that all important queries are fast. Run `EXPLAIN (ANALYZE, BUFFERS)` on representative staging queries, inspect actual query predicates/orderings, and compare read/write trade-offs before adding indexes.

## 7. Storage model — what is and is not known

### What is known

The schema uses integer minor units for money and basis points for tax rates. Sale items preserve product/price/tax snapshots. Stock movements are append-only by API convention and have a per-tenant idempotency key. Sales and event payloads are relational/JSONB-backed as defined by Prisma.

### What is not known

No read-only connection to a representative PostgreSQL database was available during this inspection. Therefore, the following are **NOT MEASURED**:

- Actual bytes per Sale, SaleItem, StockMovement, SalePayment, OutboxEvent and AuditLog row.
- Index bytes and TOAST usage.
- Table bloat and vacuum behaviour.
- WAL bytes per completed sale.
- Actual database size and growth/day.
- Query p95/p99, CPU, IOPS, cache hit rate and lock waits.
- Real tenant/store data distribution.

### Required measurement query (run on staging only)

```sql
SELECT
  schemaname,
  relname AS table_name,
  n_live_tup AS estimated_live_rows,
  pg_size_pretty(pg_relation_size(relid)) AS heap_size,
  pg_size_pretty(pg_indexes_size(relid)) AS index_size,
  pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
  CASE WHEN n_live_tup > 0
       THEN round(pg_total_relation_size(relid)::numeric / n_live_tup, 1)
       ELSE NULL
  END AS approx_total_bytes_per_live_row
FROM pg_stat_user_tables
ORDER BY pg_total_relation_size(relid) DESC;
```

`n_live_tup` is a PostgreSQL statistics estimate, not an exact count. Repeat after representative test batches and after vacuum/analyze to understand variance. Track daily table-size deltas over at least a representative test period.

Storage projection formula:

```text
projected table storage = measured bytes per retained row
                         × projected retained row count
                         + expected index/TOAST overhead
                         + operational headroom
```

Use actual table-level measurements. Do not multiply an assumed generic row width by row counts and call it an AWS storage estimate.

## 8. Database sizing decision

**Decision: do not select a production DB instance class yet.**

The appropriate next comparison is a representative PostgreSQL 16 staging test against at least two RDS configurations (a general-purpose baseline and a memory-optimised candidate), using the same Multi-AZ topology and realistic data volume. Instance class, gp3 allocation, IOPS, throughput, RDS Proxy, reader usage and backups should be selected from observed metrics and AWS region-specific pricing.

Evaluate:

- CPU and memory under peak checkout and report workloads.
- `DatabaseConnections`, connection acquisition wait and pool saturation.
- `FreeableMemory`, cache hit ratio and read/write latency.
- WAL volume and checkpoint pressure.
- Lock waits (store bill counter, stock-level rows, customer credit locks).
- Replica lag for reports.
- Transaction duration and rollback rate.
- Outbox queue age and backlog.

Use a single authoritative writer for sale, stock projection and financial transactions. Direct analytical/reporting queries to readers only where eventual consistency is acceptable and explicitly documented.

## 9. Required benchmark matrix

Run in isolated staging with synthetic data and a repeatable dataset. Use both evenly distributed stores and hot-store skew.

| Test | Connected terminals | Transaction load | Data shape |
|---|---:|---|---|
| T1 | 100 | Low concurrency | 5–10 lines/bill |
| T2 | 250 | Expected average/peak | 10 lines/bill |
| T3 | 500 | 5× peak | 10 lines/bill |
| T4 | 1,000 | 5× and 10× peak | 10 lines/bill |
| T5 | 1,000 | 5× peak | 20 lines/bill |
| T6 | 1,000 | 10× stress | 20 lines/bill |
| T7 | 1,000 reconnecting | Offline backlog replay | 1 store gateway per store |
| T8 | 1 tenant / 100 stores | Sale + outbox surge | Tenant-ordering pressure |
| T9 | 100 tenants / 1 store each | Same total sale count | Tenant isolation and worker distribution |
| T10 | 10 tills / one store | Concentrated checkout burst | `Store.nextBillSeq` hot-row contention |
| T11 | Any | ERPNext unavailable, then restored | Retry, dead-letter and recovery |

Collect p50/p95/p99 for barcode lookup, sale commit, stock operations and API calls. Also collect error rates, duplicate attempts, stock projection mismatches, transaction timeouts, deadlocks, outbox oldest-event age, outbox events published/second and reconnect drain time.

## 10. Acceptance criteria to agree before production sizing

The existing project targets should be retained as the initial product-level goals, subject to defining the exact measurement point and test environment:

- Barcode response: < 200 ms target.
- Ten-item checkout: < 12 seconds target.
- Financial reconciliation variance: ₹0.00.

Additional capacity gates proposed for approval:

- 1,000 terminal sessions sustained without exhausting application/database connection pools.
- No duplicate sale, duplicate stock movement or duplicate ERP posting under retry/reconnect tests.
- No unexplained stock projection mismatch after load tests.
- Outbox oldest-event age and reconnect backlog drain remain within a business-approved SLA.
- Database failover does not create duplicate or partially committed sales.
- p95/p99 and error-rate thresholds are agreed from demo-store telemetry before commercial launch.

## 11. 30/60/90-day sequence

### Days 0–30 — Establish evidence

1. Capture a consistent branch/commit and confirm test database isolation.
2. Instrument sale-path statements, transaction duration, stock update waits and outbox delivery.
3. Run a 10-till demo-store baseline; obtain real bills/till/day and items/bill.
4. Measure row sizes and indexes on representative PostgreSQL 16 staging data.
5. Benchmark one high-volume tenant separately from many smaller tenants.
6. Audit whether local offline gateway and durable offline queue exist in code and tests.

### Days 31–60 — Remove measured bottlenecks

1. Optimise only the proven hot sale-path operations; retain idempotency and stock invariants.
2. Tune outbox batch/interval/worker execution from measured event age and ordering needs.
3. Validate connection pooling and Prisma transaction behaviour against RDS Proxy, if selected.
4. Define append-only table retention/archive policies with accounting/statutory approval.
5. Prototype one store gateway serving multiple tills and reconcile against central cloud.

### Days 61–90 — Scale validation and launch gate

1. Run 100/250/500/1,000 terminal load ladder.
2. Run reconnect storm and ERPNext outage/recovery tests.
3. Compare RDS general-purpose and memory-optimised candidates.
4. Restore backups and test database failover.
5. Obtain GST/finance sign-off and approve offline payment/credit policy.
6. Publish capacity report v1.0 with measured throughput, instance choice, storage forecast and monthly AWS cost.

## 12. Decisions still required

1. Actual daily bills per till and average items per bill from the demo store.
2. Whether 100 stores are predominantly one tenant, multiple tenants, or a mix.
3. Peak store concentration (even distribution vs. one or a few busy branches).
4. Required outbox/ERPNext sync SLA during normal operation and after network recovery.
5. Retention periods for sales, stock movements, audit and outbox records, subject to statutory/finance approval.
6. Offline eligibility for UPI/card, Khata, refunds, manager overrides and invoice numbering.
7. Named finance/GST approver and qualified CA/GST reviewer.

## 13. Evidence references

- [Prisma schema — Sale, SaleItem, SalePayment, StockLevel, StockMovement and OutboxEvent](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/prisma/schema.prisma)
- [Sale service](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/sales/saleService.ts)
- [Sale total and line cap](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/sales/saleTotals.ts)
- [Stock ledger service](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/inventory/stockLedger.ts)
- [Reservation service](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/inventory/reservations.ts)
- [Outbox runner](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/events/outboxRunner.ts)
- [Outbox dispatcher](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/events/outboxDispatcher.ts)
- [Outbox publisher](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/events/publisher.ts)
- [ERP outbox publisher](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/erp/outboxPublisher.ts)
- [ERP sale adapter](https://github.com/amburax/G-POS/blob/feature/garment-product-flow/apps/web/src/server/erp/saleAdapter.ts)

---

**Prepared as a preliminary engineering planning artifact. No source files, databases, or cloud resources were changed.**
