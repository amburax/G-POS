# AMBURAX G-POS — PHASE C: PREFLIGHT, CONTRACT FREEZE & WORKSTREAM EXECUTION PLAN

| Metadata | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Retail & Garment Point of Sale) |
| **Master Orchestrator** | AGENT 00 — Master Engineering Orchestrator |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` (Branch: `feature/garment-product-flow`) |
| **Base Commit SHA** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Preflight Snapshot** | `D:\AMBURAX-REPOSITORY-BACKUPS\G-POS\backup-phase-c-preflight` |
| **Date** | 2026-11-17T10:18:00+05:30 |
| **Status** | **PREFLIGHT VERIFIED — IMPLEMENTATION AUTHORIZED** |

---

## 1. Preflight Verification & Repository Safety Audit

| Check | Target / Condition | Actual Value / Evidence | Status |
| :--- | :--- | :--- | :---: |
| **Canonical Root** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` | Confirmed via `git rev-parse --show-toplevel` | **PASS** |
| **Current Branch** | `feature/garment-product-flow` | Tracking `origin/feature/garment-product-flow` | **PASS** |
| **Base Commit** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` | Verified identical to approved commit SHA | **PASS** |
| **Working Tree** | Zero unapproved application changes | Only documentation in `PROJECT-DOCUMENTATION/` & `qa-assessment/` | **PASS** |
| **External Backup** | `D:\AMBURAX-REPOSITORY-BACKUPS\G-POS` | Full historical backup (`backup-20261115-193858`) + Phase C preflight snapshot (`backup-phase-c-preflight`) | **PASS** |
| **Git Safety** | Zero destructive git commands | No git reset, no git clean, no forced checkouts | **PASS** |

---

## 2. Phase B.1 Contract Freeze Sign-Off

The architecture contract defined in [`qa-assessment/PHASE-B-OWNER-DECISION-AND-IMPLEMENTATION-CONTROL.md`](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/qa-assessment/PHASE-B-OWNER-DECISION-AND-IMPLEMENTATION-CONTROL.md) is formally **FROZEN** for Phase C implementation:

1. **Lock Hierarchy (Canonical 6-Level DAG)**:
   $$\text{Customer } (L_1) \longrightarrow \text{Store } (L_2) \longrightarrow \text{StockLevel } (L_3) \longrightarrow \text{StockReservation } (L_4) \longrightarrow \text{PendingPriceChange } (L_5) \longrightarrow \text{KhataAccount } (L_6)$$
   - *Intra-level order*: All multi-variant operations in $L_3, L_4, L_5$ MUST be sorted strictly by `variantId ASC`.
2. **Missing StockLevel Row Handling**:
   - Atomic canonical upsert:
     ```sql
     INSERT INTO "stock_levels" ("id", "tenantId", "storeId", "variantId", "quantity", "createdAt", "updatedAt")
     VALUES ($id, $tenantId, $storeId, $variantId, 0, NOW(), NOW())
     ON CONFLICT ("tenantId", "storeId", "variantId")
     DO UPDATE SET "quantity" = "stock_levels"."quantity"
     RETURNING "id", "quantity";
     ```
3. **Price-Change FIFO & Batch Choice**:
   - Preserve `consumeOlderStock()` semantics: older price batch consumed first; causation ID chain links exact movement ID to `ProductVariantUpdated`.
4. **Intermediate Movement Balance Projection**:
   - Prefix sum arithmetic guarantees exact, monotonic `balanceAfter` across duplicate and interleaved cart lines.
5. **Audit Transaction Boundary**:
   - Mandatory execution of `writeAuditLogTx` *inside* `tx` for all sales, returns, cancels, and exchanges.
6. **Outbox Worker Contract**:
   - Autonomous Node.js daemon using `FOR UPDATE SKIP LOCKED`, bounded dispatch (`p-limit`), and tenant failure isolation.

---

## 3. Strict File Ownership Map (Zero Overlap)

| Workstream | File Path | Exclusive Owner Agent | Independent Reviewer |
| :--- | :--- | :---: | :---: |
| **Workstream A** (Security) | `apps/web/src/app/api/v1/operations/start-sync/route.ts` | **AGENT 07** | AGENT 06 |
| **Workstream A** (Security) | `apps/web/src/lib/env.ts` | **AGENT 07 / AGENT 10** | AGENT 06 |
| **Workstream A** (Security) | `apps/web/src/lib/request.ts` | **AGENT 07** | AGENT 06 |
| **Workstream A** (Availability)| `apps/web/src/app/api/v1/health/route.ts` | **AGENT 10** | AGENT 06 |
| **Workstream A** (Testing) | `apps/web/src/test/startSyncSecurity.test.ts` | **AGENT 07** | AGENT 06 |
| **Workstream A** (Testing) | `apps/web/src/test/healthRoute.test.ts` | **AGENT 10** | AGENT 06 |
| **Workstream B1** (CAP-01) | `apps/web/src/server/sales/saleService.ts` | **AGENT 04 / AGENT 05** | AGENT 06 / AGENT 08 |
| **Workstream B1** (CAP-01) | `apps/web/src/server/inventory/reservations.ts` | **AGENT 04 / AGENT 05** | AGENT 06 |
| **Workstream B1** (CAP-01) | `apps/web/src/server/catalog/priceChanges.ts` | **AGENT 04** | AGENT 06 |
| **Workstream B1** (Testing) | `apps/web/src/test/cap01Scenarios.test.ts` | **AGENT 06** | AGENT 00 |
| **Workstream B2** (Returns) | `apps/web/src/server/sales/returnService.ts` | **AGENT 04** | AGENT 06 |
| **Workstream B3** (Exchange) | `apps/web/src/server/sales/exchangeService.ts` | **AGENT 04** | AGENT 06 |
| **Workstream B4** (Khata) | `apps/web/src/server/sales/saleCancelService.ts` | **AGENT 04** | AGENT 06 |
| **Workstream C** (Outbox) | `apps/web/src/server/ops/outboxWorker.ts` | **AGENT 10** | AGENT 08 / AGENT 06 |
| **Workstream C** (Outbox) | `apps/web/src/server/ops/outboxRunner.ts` | **AGENT 10** | AGENT 08 / AGENT 06 |
| **Workstream C** (Testing) | `apps/web/src/test/outboxWorker.test.ts` | **AGENT 06** | AGENT 00 |

---

## 4. Execution Sequence & Verification Gates

```mermaid
flowchart TD
    Preflight["Preflight & Safety Baseline Verified"] --> A["Workstream A: Security & Health<br/>(Backdoor removal, service auth, health route)"]
    Preflight --> B1["Workstream B1: CAP-01 Core<br/>(saleService set-based batch rewrite)"]
    Preflight --> C["Workstream C: Standalone Outbox<br/>(outboxWorker SKIP LOCKED runner)"]

    A --> GateA["Gate A: Security QA Verification<br/>(startSyncSecurity.test.ts, healthRoute.test.ts)"]
    B1 --> GateB1["Gate B1: CAP-01 Scenarios 1-19<br/>(cap01Scenarios.test.ts)"]
    C --> GateC["Gate C: Outbox Reliability QA<br/>(outboxWorker.test.ts)"]

    GateB1 --> B2["Workstream B2: Return Stock Correction"]
    B2 --> B3["Workstream B3: Exchange Tender Netting"]
    B3 --> B4["Workstream B4: Khata Void Reversal"]
    B4 --> B5["Workstream B5: Audit Tx Boundaries"]

    GateA & GateC & B5 --> FinalGate["AGENT 00 Master Integration Verification"]
```
