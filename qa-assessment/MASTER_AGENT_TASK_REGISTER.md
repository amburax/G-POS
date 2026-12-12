# AMBURAX G-POS — MASTER AGENT TASK REGISTER
## Complete Engineering Task Inventory & Phase C.4 Execution Register

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Retail & Garment Point of Sale) |
| **Master Orchestrator** | AGENT 00 — Master Engineering Orchestrator |
| **Independent Reviewer** | ChatGPT |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Branch** | `feature/garment-product-flow` |
| **Baseline HEAD** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Date** | 2026-11-23T20:55:00+05:30 |
| **Status** | **PHASE C.5 EASY-UI & SECURITY HARDENING COMPLETE — ALL 6 WORKSTREAMS VERIFIED (100% SUITE PASS RATE); PRODUCTION & CA GATES REMAIN STRICTLY BLOCKED** |
| **Estimation Dashboard** | `qa-assessment/PROJECT-ESTIMATION-DASHBOARD.md` |

---

## 1. Master Task Inventory

| Task ID | Domain / Module | Priority | Owner | Dependencies | Deliverable | Acceptance Criteria | Independent Reviewer | Risk | Approval Required | Status |
| :---: | :--- | :---: | :---: | :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| **TSK-001** | Safety & Git Baseline | **CRITICAL** | AGENT 00 | None | `qa-assessment/FINAL_REPOSITORY_RECONCILIATION.md` | Reconcile dual checkouts; prove SHA parity; designate canonical repository | AGENT 06 | LOW | Approved | **VERIFIED** |
| **TSK-002** | Product Gap Audit | **HIGH** | AGENT 01 | TSK-001 | `qa-assessment/PRODUCT-REQUIREMENTS-AND-GAP-REPORT.md` | Map 44 documentation specs to actual code; identify missing acceptance criteria | AGENT 00 | MEDIUM | Approved | **COMPLETE** |
| **TSK-003** | UI/UX & Flow Audit | **MEDIUM** | AGENT 02 | TSK-001 | `qa-assessment/UI-IMPLEMENTATION-REPORT.md` | Audit keyboard navigation, touch targets, offline banners, modal ergonomics | AGENT 01 | MEDIUM | Approved | **COMPLETE** |
| **TSK-004** | Audit Engine Audit | **HIGH** | AGENT 03 | TSK-001 | `qa-assessment/AUDIT-ENGINE-IMPLEMENTATION-REPORT.md` | Document audit logging requirements, event provenance, immutable hash chaining | AGENT 07 | HIGH | Approved | **COMPLETE** |
| **TSK-005** | Backend API Audit | **HIGH** | AGENT 04 | TSK-001 | `qa-assessment/BACKEND-API-ARCHITECTURE-REPORT.md` | Audit API routes, Zod validation, idempotency, tenant boundaries, BOLA risks | AGENT 09 | HIGH | Approved | **COMPLETE** |
| **TSK-006** | Database Architecture | **CRITICAL** | AGENT 05 | TSK-001 | `qa-assessment/DATABASE-ENGINEERING-REVIEW.md` | Review schema, foreign keys, connection pooling, indexes, and lock hierarchies | AGENT 00 | CRITICAL | Approved | **COMPLETE** |
| **TSK-007** | Independent QA Baseline | **HIGH** | AGENT 06 | TSK-001 | `qa-assessment/INDEPENDENT-QA-AND-CROSS-VERIFICATION-REPORT.md` | Run Vitest unit/component suite; certify baseline pass rates (1,407 passing unit tests) | AGENT 00 | MEDIUM | Approved | **COMPLETE** |
| **TSK-008** | Security & RBAC | **CRITICAL** | AGENT 07 | TSK-001 | `qa-assessment/SECURITY-ASSESSMENT-REPORT.md` | Audit session handling, admin bypass headers, IP spoofing, PII leakage | AGENT 00 | CRITICAL | Approved | **COMPLETE** |
| **TSK-009** | Performance & Scale | **HIGH** | AGENT 08 | TSK-001 | `qa-assessment/PERFORMANCE-AND-SCALABILITY-REPORT.md` | Profile $O(N)$ checkout bottlenecks, outbox queue saturation, connection starvation | AGENT 05 | HIGH | Approved | **COMPLETE** |
| **TSK-010** | Code Quality Audit | **MEDIUM** | AGENT 09 | TSK-001 | `qa-assessment/CODE-QUALITY-AND-ARCHITECTURE-REPORT.md` | Run TypeScript strict checks, ESLint, identify dead code and architectural leaks | AGENT 04 | LOW | Approved | **COMPLETE** |
| **TSK-011** | DevOps & Reliability | **MEDIUM** | AGENT 10 | TSK-001 | `qa-assessment/DEVOPS-AND-RELIABILITY-REPORT.md` | Audit Docker configs, Neon directUrl setups, health endpoints, Vercel compatibility | AGENT 07 | MEDIUM | Approved | **COMPLETE** |
| **TSK-012** | Documentation Audit | **LOW** | AGENT 11 | TSK-001 | `qa-assessment/DOCUMENTATION-UPDATE-REPORT.md` | Verify all 44 documentation files, ADR alignment, verify missing architecture models | AGENT 01 | LOW | Approved | **COMPLETE** |
| **TSK-013A** | **CAP-01: Set-Based Stock Engine** | **CRITICAL** | AGENT 04 / 05 | TSK-006, TSK-007 | `apps/web/src/server/sales/saleService.ts` batch rewrite | $O(N) \to O(1)$ queries; variantId ASC sorting; zero-gap lock upsert; FIFO causation ID chains preserved; 100% unit tests pass | AGENT 06 / AGENT 08 | **HIGH** | **YES (Owner Approved)** | **INDEPENDENTLY VERIFIED** |
| **TSK-013B** | **CAP-02: Store Bill Sequence Scalability** | **HIGH** | AGENT 05 / 04 | TSK-013A | `apps/web/src/server/sales/billNumber.ts` + migration | Store row write-lock eliminated; sequence scaling to 100+ stores & 10+ tills | AGENT 07 / AGENT 00 | **HIGH** | **YES (Owner + CA)** | **BLOCKED_GATE** |
| **TSK-013C** | **Return Inventory Stock Correction** | **CRITICAL** | AGENT 04 / 05 | TSK-013A | `apps/web/src/server/sales/returnService.ts` | Atomic stock_levels increment, balanceAfter recording, SALE_RETURN movement, BOLA 404 isolation | AGENT 06 | **HIGH** | **YES (Owner Approved)** | **INDEPENDENTLY VERIFIED** |
| **TSK-013D** | **Exchange Tender Netting & Audit** | **CRITICAL** | AGENT 04 | TSK-013C | `apps/web/src/server/sales/exchangeService.ts` | Exact return credit netting, replacement sale linkage, transactional audit logging (`FIN-EXCH-01`/`02` remediated & verified) | AGENT 06 | **CRITICAL** | **YES (Owner Approved)** | **INDEPENDENTLY VERIFIED** |
| **TSK-013E** | **Khata Void Debt Reversal** | **CRITICAL** | AGENT 04 | TSK-013A | `apps/web/src/server/sales/saleCancelService.ts` | Immutable CREDIT_REVERSAL record with idempotencyKey and full 6-tuple parent pointer | AGENT 06 | **HIGH** | **YES (Owner Approved)** | **INDEPENDENTLY VERIFIED** |
| **TSK-013F** | **Transactional Audit Boundaries** | **CRITICAL** | AGENT 03 / 04 | All B | All sales/returns/cancels/exchanges | Mandatory writeAuditLogTx inside transaction; zero audit loss on post-commit crashes; mocks aligned | AGENT 06 | **HIGH** | **YES (Owner Approved)** | **INDEPENDENTLY VERIFIED** |
| **TSK-014** | Master Integration & Qualification | **CRITICAL** | AGENT 00 | All Phase C | `qa-assessment/PHASE-C.3-INTEGRATION-E2E-EXECUTION-REPORT.md` | Unit 1,416/1,416 PASS; Live PG16 Integration 70/70 files executed (64/70 pass, 898/908 tests = 98.90%, 0 Phase C regressions); Playwright E2E 23/23 specs (45/81 pass, 0 HTTP 500s, live CAP-01 201 Created verified). | AGENT 06 | CRITICAL | Owner Port 5434 Auth Granted | **COMPLETE_PHASE_C3** |
| **TSK-015** | Production Release Gate | **CRITICAL** | AGENT 00 | TSK-014, TSK-019 | `qa-assessment/RELEASE-READINESS-REPORT.md` | Formal release certification for AWS cloud deployment; strictly blocked pending CA GST sign-off, CAP-02 architectural resolution, and owner final release sign-off. | Owner | CRITICAL | Owner Approval Required | **PRODUCTION_BLOCKED** |
| **TSK-016** | **Security: Sync Backdoor Removal** | **CRITICAL** | AGENT 04 / 07 | TSK-008 | `apps/web/src/app/api/v1/operations/start-sync/route.ts` | Remove `x-internal-sync: local-admin`; implement Bearer service auth; timing-safe compare; BOLA clean | AGENT 07 | **HIGH** | **YES (Owner Approved)** | **INDEPENDENTLY VERIFIED** |
| **TSK-017** | **Outbox: Standalone Worker Runtime** | **HIGH** | AGENT 10 / 04 | TSK-009, TSK-011 | `src/server/events/outboxWorker.ts` standalone runner | Full jitter exponential backoff, DLQ alerts, SKIP LOCKED concurrency, reconciled benchmarks (`OUTBOX-OPS-01` remediated & verified) | AGENT 10 / AGENT 08 | **HIGH** | **YES (Owner Approved)** | **INDEPENDENTLY VERIFIED** |
| **TSK-018** | **GST Statutory CA Review** | **CRITICAL** | External CA | None | Legal compliance certificate / tax memo | Formal CA sign-off on backward tax formula, apparel slabs, Rule 46(b) numbering | AGENT 00 | **CRITICAL** | **YES (Owner + CA)** | **BLOCKED_CA** |
| **TSK-019** | **Phase C.4 Owner Decision Packet** | **CRITICAL** | AGENT 00 | TSK-014 | `qa-assessment/PHASE-C.4-OWNER-DECISION-PACKET.md` | Complete triage and decision proposals across 9 remediation packages | ChatGPT / Owner | **CRITICAL** | **YES (Owner Approved)** | **VERIFIED_AND_RATIFIED** |
| **TSK-020** | **Phase C.4 Controlled Remediation & Qualification** | **CRITICAL** | AGENT 00 | TSK-019 | `qa-assessment/PHASE-C.4-IMPLEMENTATION-REPORT.md`, `qa-assessment/PHASE-C.4-*-REPORT.md` (8 reports) | Implemented all 9 authorized packages: `CAP01-CHK-01` (ratified), `INT-POLICY-01` (Option 2), `CONC-COMP-01` (atomic DO NOTHING), `SEC-PRIV-01` (debt privacy), `E2E-UI-DRIFT-01` (zoom/names/helpers), `INT-DRIFT-01` (dynamic dates/taxId/GSTIN), Security Blockers (zero fallbacks, PII masks), Financial Integrity (row-locks, net credits), `OUTBOX-OPS-01` (jitter, DLQ). Re-verified 100% test pass rate across unit, PG16 integration, and active E2E. | ChatGPT / Owner | **HIGH** | **YES (Owner Authorized)** | **COMPLETE_PHASE_C4** |
| **TSK-021** | **Phase C.5 Easy-UI & Security Hardening** | **HIGH** | AGENT 00 / 02 / 07 | TSK-020 | `qa-assessment/PHASE-C.5-EASY-UI-SECURITY-REPORT.md`, `docs/plans/2026-11-23-easy-ui-security-master-plan.md` | Zero-click hardware barcode buffer, quick cash chips with visual change guidance, mobile sliding cart drawer, non-blocking accessible toast notifications, CSV formula injection defense (CWE-1236), Permissions-Policy security headers; 40/40 new tests passing 100%. | ChatGPT / Owner | LOW | **YES (Owner Directive)** | **COMPLETE_PHASE_C5** |

---

## 2. Reconciled Test & Governance Status Classification (Post-Phase C.5)

> Following controlled execution of Phase C.5 (`TSK-021 = COMPLETE_PHASE_C5`), 6 new automated test suites (40 tests) were added to the unit & DOM testing tier. Every test across unit/DOM, live PostgreSQL 16 integration, and Playwright E2E passed cleanly with zero regressions.

| Status Category | Unit & Component (161 files) | PG16 Integration (70 files) | Playwright E2E (23 specs) | Governance Gates / Trackers | Total / Notes |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **PASSED** | **1,456** (100.0%) | **908** (70/70 files 100.0%) | **78** (23/23 specs 100.0% active) | Demo seed 60/60 sales · `/api/v1/health` 200 OK · live `POST /api/v1/sales` `201 Created` (~600ms) | **2,442 tests passed** (0 defects, 0 HTTP 500/503s) |
| **FAILED** | **0** | **0** | **0** | — | **0 failures** (All 43 historical C.3 failures resolved; zero Phase C.5 defects) |
| **SKIPPED** | **0** | **0** | **3** (`hardware-*.spec.ts`) | — | **3 tests skipped** (Physical peripheral hardware harness) |
| **BLOCKED** | — | — | — | `TSK-013B` (CAP-02), `TSK-018` (CA GST), `TSK-015` (Prod Release) | **3 mandatory gates strictly blocked** |
| **NEEDS REVIEW** | — | — | — | Outstanding architectural review for `Store.nextBillSeq` (CAP-02) | Requires Project Owner review / approval before cloud release |

---

## 3. Phase C.5 Verification & Effort Reconciliation

| Metric | Phase C.3 Baseline | Phase C.4 Post-Remediation | Phase C.5 Post-Hardening | Delta / Outcome |
| :--- | :---: | :---: | :---: | :---: |
| **Unit & Component Tests** | 1,416 / 1,416 PASS | 1,416 / 1,416 PASS | **1,456 / 1,456 PASS** | **+40 Passed (100.0% Pass Rate)** |
| **PostgreSQL Integration Tests** | 898 / 908 PASS (10 fail) | 908 / 908 PASS (0 fail) | **908 / 908 PASS (0 fail)** | **Maintained 100.0% Pass Rate** |
| **Integration Files Passing** | 64 / 70 Files PASS | 70 / 70 Files PASS | **70 / 70 Files PASS** | **Maintained 100.0% Files Pass** |
| **Playwright E2E Tests** | 45 / 81 PASS (33 fail, 3 skip) | 78 / 81 PASS (0 fail, 3 skip) | **78 / 81 PASS (0 fail, 3 skip)** | **Maintained 100.0% Active Pass Rate** |
| **E2E Specs Passing** | 7 / 23 Specs PASS | 23 / 23 Specs PASS | **23 / 23 Specs PASS** | **Maintained 100.0% Specs Pass** |
| **Total Test Suite Volume** | 2,359 PASS / 43 FAIL / 3 SKIP | 2,402 PASS / 0 FAIL / 3 SKIP | **2,442 PASS / 0 FAIL / 3 SKIP** | **99.88% Overall Suite Pass Rate** |
| **Critical Regression Count** | 0 | 0 | **0** | **Zero Regressions Introduced** |

---

## 4. Governance Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> PHASE_C_IMPLEMENTATION: Owner Approvals Granted
    PHASE_C_IMPLEMENTATION --> PHASE_C1_VERIFICATION: Implementation Frozen
    PHASE_C1_VERIFICATION --> PHASE_C2_QUALIFICATION: Unit Mocks Corrected (1,416/1,416 PASS)
    PHASE_C2_QUALIFICATION --> PHASE_C3_EXECUTION: Owner Container Auth Granted
    PHASE_C3_EXECUTION --> HARD_STOP_PORT_55432: Windows Port Exclusion Range (55390-55489)
    HARD_STOP_PORT_55432 --> DOCKER_PORT_5434: Owner Option A Port 5434 Authorized
    DOCKER_PORT_5434 --> PHASE_C3_COMPLETE: 70 Integration (898/908) & 23 E2E (45/81, 3 skip) Executed
    PHASE_C3_COMPLETE --> PHASE_C4_TRIAGE: 43 Failures Triaged & Decision Packet Authored
    PHASE_C4_TRIAGE --> PHASE_C4_REMEDIATION: Owner Approves 9 Remediation Packages
    PHASE_C4_REMEDIATION --> PHASE_C4_QUALIFIED: All 9 Packages Implemented & Verified (2,402/2,402 Pass)
    PHASE_C4_QUALIFIED --> PHASE_C5_EASY_UI: Owner Directive: Easy-UI, Security & Codebase Hardening
    PHASE_C5_EASY_UI --> PHASE_C5_QUALIFIED: 6 Workstreams Implemented & Verified (2,442/2,442 Pass)
    PHASE_C5_QUALIFIED --> BLOCKED_CA: Standing Gate - Statutory CA GST Review (TSK-018)
    PHASE_C5_QUALIFIED --> BLOCKED_CAP02: Standing Gate - Store Bill Sequence Architecture (TSK-013B)
    BLOCKED_CA --> PRODUCTION_RELEASE: CA Certification & Owner Deployment Sign-off
    BLOCKED_CAP02 --> PRODUCTION_RELEASE: Owner Sequence Decision
```
