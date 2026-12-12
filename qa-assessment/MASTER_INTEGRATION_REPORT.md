# AMBURAX G-POS — MASTER MULTI-AGENT ENGINEERING INTEGRATION REPORT

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS — Multi-Tenant Retail Management SaaS |
| **Document Ref** | AMB-MASTER-INTEG-001 |
| **Authority** | AGENT 00 — MASTER ENGINEERING ORCHESTRATOR |
| **Date** | 2026-11-17T01:52:00+05:30 |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Base Commit SHA** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` (`feature/garment-product-flow`) |
| **Status** | **PHASE A DISCOVERY COMPLETE — PHASE B CONTRACT FREEZE & ARCHITECTURE SYNTHESIS** |

---

## 1. Executive Program Mission & Multi-Agent Authority

AMBURAX G-POS is engineered as an enterprise-grade multi-tenant retail POS and store operations SaaS tailored for high-volume retail chains (initiating in India with international readiness). The platform is architected to support **100+ stores in Year 1**, each operating **10+ simultaneous POS terminals** (totaling **1,000+ registered retail terminals**). This operational scale demands:
1. Sub-300ms keyboard-driven checkout.
2. Absolute double-entry financial ledger correctness with ₹0 unexplained variance.
3. Cryptographically immutable audit trails and statutory GST/e-Invoicing compliance.
4. Resilient local offline-first billing with conflict-free cloud synchronization.
5. Strict tenant isolation preventing cross-tenant data leakage.

In accordance with master orchestration standards, **Phase A (Parallel Read-Only Discovery)** was executed across **11 specialized autonomous engineering subagents**. All investigations adhered strictly to read-only boundaries: zero application code was mutated, zero database migrations were executed, and working trees in the canonical repository remained 100% clean and invariant.

---

## 2. Multi-Agent Discovery Synthesis (All 11 Tracks Complete)

Every specialized agent has submitted its comprehensive forensic findings. The complete portfolio of Phase A deliverables is preserved in `qa-assessment/`:

```
qa-assessment/
├── MULTI_AGENT_MASTER_PLAN.md                     (Program execution roadmap)
├── MASTER_AGENT_TASK_REGISTER.md                  (15 master task tracking entries)
├── OPEN-ISSUES-AND-BLOCKERS.md                    (Active architectural risk register)
├── FINAL_REPOSITORY_RECONCILIATION.md             (Ancestry proof: Repo A is 135 commits ahead of Repo B)
├── PRE_CAP01_REPOSITORY_PROTECTION_REPORT.md      (100% SHA-256 verified external backup)
├── PRODUCT-REQUIREMENTS-AND-GAP-REPORT.md         [AGENT 01] (38.9 KB - 22 FRs, 8 NFRs, 10 gaps)
├── UI-IMPLEMENTATION-REPORT.md                    [AGENT 02] (35.1 KB - Dual-terminal schism, F-keys, offline UI)
├── AUDIT-ENGINE-IMPLEMENTATION-REPORT.md          [AGENT 03] (24.9 KB - Immutable ledger blueprint, outbox audit)
├── BACKEND-API-ARCHITECTURE-REPORT.md             [AGENT 04] (47.3 KB - 5 critical defects, 2 feature gaps)
├── DATABASE-ENGINEERING-REVIEW.md                 [AGENT 05] (30.6 KB - Lock hierarchies, deadlocks, 3.2B rows/yr)
├── INDEPENDENT-QA-AND-CROSS-VERIFICATION-REPORT.md[AGENT 06] (30.8 KB - 1,385 tests passing at 99.93%)
├── SECURITY-ASSESSMENT-REPORT.md                  [AGENT 07] (28.4 KB - Auth rate limit bypass, PII leakage, BOLA)
├── PERFORMANCE-AND-SCALABILITY-REPORT.md          [AGENT 08] (27.9 KB - Store row lock contention, outbox backlogs)
├── CODE-QUALITY-AND-ARCHITECTURE-REPORT.md        [AGENT 09] (25.9 KB - TypeScript strictness, boundaries, env bypass)
├── DEVOPS-AND-RELIABILITY-REPORT.md               [AGENT 10] (25.6 KB - Health check 404, serverless outbox freeze)
└── DOCUMENTATION-UPDATE-REPORT.md                 [AGENT 11] (45.3 KB - 44 spec audit, tax formula inversion)
```

---

## 3. Cross-Agent Triangulation & Verified Critical Defects

A major milestone of this multi-agent discovery is **independent cross-corroboration**. Multiple independent agents, operating in isolated analysis contexts, converged upon identical critical flaws:

```mermaid
flowchart TD
    subgraph CorroboratedDefects["Cross-Corroborated Critical Defects"]
        D1["DEFECT-01: Return Service Bypasses Stock Ledger
        (Shelf stock never restored)"]
        D2["DEFECT-02: Offline POS Engine Disconnected
        (PosTerminal ignores offlineDb on dropouts)"]
        D3["DEFECT-03: Exchange Service Cash Distortion
        (Charges full price instead of net difference)"]
        D4["DEFECT-04: Ghost Khata Debt on Bill Void
        (Cancelled Udhar bills leave customer debt active)"]
        D5["DEFECT-05: Store.nextBillSeq Hot-Row Contention
        (Serializes all 10 tills behind single row lock)"]
        D6["DEFECT-06: Out-of-Transaction Audit Writes
        (Post-commit crashes cause silent audit loss)"]
        D7["DEFECT-07: Unauthenticated Sync Bypass
        (x-internal-sync: local-admin grants admin)"]
        D8["DEFECT-08: Health Check 404
        (Load balancer / ingress marks pods dead)"]
    end

    A1["Agent 01: Product"] --> D1 & D2 & D3 & D4
    A2["Agent 02: UI/UX"] --> D2
    A3["Agent 03: Audit"] --> D6
    A4["Agent 04: Backend"] --> D1 & D3 & D4 & D7
    A5["Agent 05: Database"] --> D1 & D5 & D6
    A7["Agent 07: Security"] --> D7
    A8["Agent 08: Performance"] --> D5
    A9["Agent 09: Code Quality"] --> D6
    A10["Agent 10: DevOps"] --> D8
```

### Detailed Breakdown of Critical Defects:

1. **DEFECT-01 (Inventory Corruption — Return Service Bypass):**  
   *Discovered by AGENT 01, AGENT 04, AGENT 05.*  
   In `apps/web/src/server/sales/returnService.ts` (lines 184–201), customer returns insert raw records into `stock_movements` without invoking `applyStockMovement()` and without updating the `stock_levels` table. The shelf stock balance is never replenished, permanently corrupting inventory authority.
2. **DEFECT-02 (POS Availability — Offline Engine Disconnected):**  
   *Discovered by AGENT 01, AGENT 02.*  
   In `apps/web/src/app/(app)/pos/PosTerminal.tsx` (line 1213), although `offlineDb.ts`, `offlineStore.ts`, and `useOfflineSync.ts` are implemented, `completeSale()` executes plain network `fetch('/api/v1/sales')`. If connectivity drops, checkout fails immediately with a network error instead of falling back to local IndexedDB.
3. **DEFECT-03 (Financial Distortion — Exchange Cash Double-Charging):**  
   *Discovered by AGENT 01, AGENT 04.*  
   In `apps/web/src/server/sales/exchangeService.ts` (lines 166–180), when a customer exchanges an item, `createSale()` is invoked with the full gross value of the replacement item rather than the net difference (`newSaleTotalMinor - returnTotalMinor`). The customer's return credit is omitted from tenders, recording false inflated revenue and creating fatal cash drawer reconciliation discrepancies.
4. **DEFECT-04 (Khata Ledger Corruption — Ghost Debt on Void):**  
   *Discovered by AGENT 01, AGENT 04.*  
   In `apps/web/src/server/sales/saleCancelService.ts` (lines 109–175), voiding a sale reverses stock movements and marks payments void, but fails to reverse `khata_receivable_entries`. Cancelled Udhar credit sales remain active as uncollected customer liabilities in `openBills()`.
5. **DEFECT-05 (Concurrency Bottleneck — Hot-Row Bill Sequence Lock):**  
   *Discovered by AGENT 05, AGENT 08.*  
   In `apps/web/src/server/sales/saleService.ts` (lines 627–632), `Store.nextBillSeq` is incremented at transaction start, acquiring an exclusive `FOR UPDATE` row lock on the `Store` record for the entire 2.3–5.5 second duration of checkout. All 10+ tills in the same store serialize into a single FIFO queue, capping store throughput to ~0.67–3.33 sales/sec.
6. **DEFECT-06 (Compliance Violation — Out-of-Transaction Audit Writes):**  
   *Discovered by AGENT 03, AGENT 05, AGENT 09.*  
   In `saleService.ts`, `saleCancelService.ts`, and `exchangeService.ts`, `writeAuditLog()` is called *after* and *outside* `db.$transaction`. If the process crashes or network resets immediately after commit, the audit record is lost permanently. Returns and Khata credit sales emit zero audit records.
7. **DEFECT-07 (Security Backdoor — Unauthenticated Sync Bypass):**  
   *Discovered by AGENT 04, AGENT 07.*  
   `apps/web/src/app/api/v1/operations/start-sync/route.ts` contains an unauthenticated bypass allowing any request with header `x-internal-sync: local-admin` to assume full tenant `OWNER` and `STORE_MANAGER` privileges without an active session cookie.
8. **DEFECT-08 (DevOps Failure — Missing Health Endpoint 404):**  
   *Discovered by AGENT 10, AGENT 11.*  
   The production deployment runbook mandates `curl http://localhost:3001/api/v1/health` expecting 200 OK. Neither `/api/v1/health` nor `/api/health` exists in the route layer (both return HTTP 404), which will cause Kubernetes and cloud load balancers to mark all instances unhealthy.

---

## 4. Phase B — Architecture & Contract Agreement

To ensure zero merge conflicts and predictable integration during Phase C implementation, the following architectural contracts and constraints are formally frozen:

### A. 6-Level Database Locking Hierarchy
All transactional write paths across sales, inventory, reservations, returns, cancellations, and credit ledgers must acquire row locks strictly in ascending numerical order:

```
[Level 1] Store Bill Sequence Lock
          (Acquired via partitioned sequence or dedicated store_bill_sequences row)
          ↓
[Level 2] Customer Row Lock
          (SELECT * FROM customers WHERE id = $id FOR UPDATE)
          ↓
[Level 3] Variant StockLevel Locks (Strict variantId ASC Ordering)
          (SELECT * FROM stock_levels WHERE variant_id = ANY($sortedIds) ORDER BY variant_id ASC FOR UPDATE)
          ↓
[Level 4] Stock Reservation Locks
          (SELECT * FROM stock_reservations WHERE id = $resId FOR UPDATE)
          ↓
[Level 5] Pending Price-Change Locks
          (SELECT * FROM price_changes WHERE id = ANY($pcIds) FOR UPDATE)
          ↓
[Level 6] Khata Credit Account & Receivable Locks
          (SELECT * FROM khata_accounts WHERE customer_id = $custId FOR UPDATE)
```
*Rule:* Sorting cart lines by `variantId ASC` prior to database execution is mandatory across all services (`saleService`, `returnService`, `exchangeService`, `stockService`) to eliminate SQLSTATE `40P01` deadlocks.

### B. Audit Engine Invariants & Action Taxonomy
1. **Transactional Atomicity:** All domain services must use `writeAuditLogTx(tx, ...)` *inside* the interactive database transaction block. No out-of-transaction audit writes are permitted.
2. **Schema Hardening:**
   - `tenantId` in `AuditLog` must be non-nullable (`String`).
   - Add `storeId` (`String?`) to enable multi-store filtering.
   - Add `previousHash` (`String?`) and `entryHash` (`String?`) using SHA-256 hash chaining:
     $$\text{entryHash} = \text{SHA-256}(\text{previousHash} \parallel \text{tenantId} \parallel \text{action} \parallel \text{entityId} \parallel \text{occurredAt} \parallel \text{payload})$$
3. **Action Taxonomy Freeze:** The 148 fragmented action strings will be consolidated into a strict TypeScript enum `AuditAction` (`SALE_CREATED`, `SALE_VOIDED`, `RETURN_PROCESSED`, `EXCHANGE_COMPLETED`, `STOCK_ADJUSTED`, `KHATA_DEBITED`, `DRAWER_OPENED`, etc.).

### C. Financial & Ledger Contracts
1. **Tax Arithmetic:** Strict adherence to ADR-081 tax-inclusive MRP pricing:
   $$\text{taxAmount} = \text{round}\left(\frac{\text{grossAmount} \times \text{rateBp}}{10000 + \text{rateBp}}\right), \quad \text{taxableAmount} = \text{grossAmount} - \text{taxAmount}$$
2. **Integer Minor Units:** All financial fields must remain strict non-negative integer paise (`BigInt` or `Int` in minor units, e.g. ₹100.50 = `10050`). Floating-point arithmetic in financial paths is strictly prohibited.
3. **Double-Entry Symmetry:** Every inventory reduction must emit a corresponding `stock_movement` and decrement `stock_levels.quantity`. Every return must restore `stock_levels.quantity` via `applyStockMovement()`. Every bill void must reverse both stock and Khata receivable entries.

### D. File Ownership Map
To prevent overlapping modifications and race conditions during Phase C implementation, explicit file domains are assigned to specific agents:

| Module / File Path | Exclusive Owning Agent | Permitted Operations |
| :--- | :---: | :--- |
| `apps/web/src/app/(app)/pos/*` | **AGENT 02** | POS keyboard shortcuts, offline cart queue, modal tab-trapping, mobile drawer |
| `apps/web/src/app/(app)/till/*` | **AGENT 02** | Consolidate terminal wedge scanner, deprecate duplicate till flows |
| `apps/web/src/components/ui/*` | **AGENT 02** | Radix Dialog migration, design token standardization (`amb-*`), a11y labels |
| `apps/web/src/server/identity/audit.ts` | **AGENT 03** | Immutable audit engine core, SHA-256 chaining, transactional audit writes |
| `apps/web/src/server/audit/*` | **AGENT 03** | Audit querying service, GST statutory audit streaming export |
| `apps/web/src/server/sales/saleService.ts` | **AGENT 04** | CAP-01 set-based checkout, Store sequence partitioning, Zod contracts |
| `apps/web/src/server/sales/returnService.ts` | **AGENT 04** | Fix inventory stock ledger restoration (`applyStockMovement`) |
| `apps/web/src/server/sales/exchangeService.ts`| **AGENT 04** | Fix exchange replacement netting and drawer reconciliation |
| `apps/web/src/server/sales/saleCancelService.ts`| **AGENT 04**| Fix Khata receivable reversal on cancelled bills |
| `apps/web/src/app/api/v1/health/route.ts` | **AGENT 04 / AGENT 10** | Implement `/api/v1/health` and `/api/health` probes |
| `apps/web/src/app/api/v1/operations/start-sync/`| **AGENT 04 / AGENT 07** | Remove unauthenticated `x-internal-sync` backdoor |
| `apps/web/prisma/schema.prisma` | **AGENT 05** | GST statutory fields, AuditLog schema hardening, performance indexes |
| `apps/web/src/server/db.ts` | **AGENT 05** | Production singleton fix (`globalThis.__prisma = db`), connection timeout tuning |
| `apps/web/src/lib/request.ts` | **AGENT 07** | Fix IP rate limiting spoofing (trusted proxy hops) |
| `apps/web/src/components/CustomerPhoneCell.tsx`| **AGENT 07 / AGENT 02** | Server-side PII masking enforcement |
| `Dockerfile`, `docker-compose.yml` | **AGENT 10** | Multi-stage Docker build, standalone Next.js container, port alignment |
| `apps/web/src/server/events/outboxWorker.ts` | **AGENT 10 / AGENT 04** | Outbox batch sleep removal, standalone worker runner harness |
| `PROJECT-DOCUMENTATION/*` | **AGENT 11** | Synchronize 44 specs with actual architecture, correct tax formulas, remove legacy links |

---

## 5. Phased Remediation Order (Phase C Implementation Sequence)

```
[SPRINT 1: P0 SECURITY & AVAILABILITY HOTFIXES] (Immediate)
├── Remove unauthenticated sync bypass (SEC-BACKDOOR-01)
├── Implement /api/v1/health probe returning 200 OK (BLK-OPS-01)
├── Fix IP rate limiting spoofing in request.ts (AMB-SEC-01)
└── Enforce production Prisma singleton in db.ts (RISK-PERF-03)

[SPRINT 2: P0 FINANCIAL & INVENTORY INTEGRITY] (High Risk - Requires Owner Approval)
├── CAP-01: Set-based zero-gap checkout with variantId ASC sorting (TSK-013)
├── Fix returnService stock_levels bypass via applyStockMovement() (INV-DEFECT-01)
├── Fix exchangeService replacement tender netting (FIN-DISTORT-01)
├── Fix saleCancelService Khata receivable entry reversals (FIN-GHOST-01)
└── Mandate writeAuditLogTx inside all database transaction blocks (RISK-AUD-01)

[SPRINT 3: P1 POS ERGONOMICS & OFFLINE RESILIENCE]
├── Wire PosTerminal.tsx to offlineDb.ts IndexedDB queue on network dropouts (BLK-UI-01)
├── Port global keyboard-wedge scanner from /till to /pos (BLK-UI-02)
├── Implement missing F2, F3, F4, F10, F11, F12 keydown listeners in PosTerminal.tsx
├── Migrate modals to Radix Dialog with focus trapping and Esc dismissal
└── Enforce minimum 44x44px touch targets on cart stepper buttons

[SPRINT 4: P1 INFRASTRUCTURE & SCALABILITY]
├── Add multi-stage Dockerfile and configure output: "standalone"
├── Remove 5s outbox sleep on full batches and add bounded concurrency (p-limit(10))
├── Add pg_trgm GIN indexes for product catalog searches
└── Implement monthly range partitioning on sales and stock_movements

[SPRINT 5: P2 DOCUMENTATION & REPOSITORY RECONCILIATION]
├── Replace fictitious iron-session references with custom DB token architecture
├── Correct tax formulas to tax-inclusive MRP pricing in GST compliance spec
├── Update ADR catalogue with CAP-01 architecture decisions
└── Remove hardcoded absolute links to Legacy Repository B in README.md
```

---

## 6. Verification and Approval Sign-Off Gate

All Phase A discovery goals have been achieved. Zero application code or database schemas were modified during Phase A. 

### Approvals Required to Begin Phase C Implementation:
1. **CAP-01 High-Risk Implementation Sign-Off:** Owner approval to execute set-based checkout optimization in `saleService.ts` and partition `Store.nextBillSeq`.
2. **Security Backdoor Deprecation:** Owner approval to eliminate `x-internal-sync: local-admin` in `/api/v1/operations/start-sync`.
3. **Outbox Runner Deployment Topology:** Decision on standalone container runner vs scheduled trigger endpoint for Transactional Outbox processing.

*Master Integration Report officially compiled and verified for AMBURAX G-POS.*
