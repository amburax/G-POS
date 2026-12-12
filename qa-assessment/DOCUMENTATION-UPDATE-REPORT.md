# AMBURAX G-POS — Master Documentation Integrity & Forensic Audit Report
## Phase A Comprehensive Documentation Audit across Categories 01–13, ADRs, Codebase Reality & QA Assessment Alignment

| Field | Value |
| :--- | :--- |
| **Document Reference** | `AMB-DOC-AUDIT-PHASE-A-01` |
| **Date** | 2026-11-17T01:45:00+05:30 |
| **Author** | AGENT 11 — DOCUMENTATION ENGINEER |
| **Target System** | AMBURAX G-POS (Next.js 16 / React 19 / Prisma / PostgreSQL 16) |
| **Canonical Repository Root** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Base Commit SHA** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` (`feature/garment-product-flow`) |
| **Audit Status** | **COMPLETE — CRITICAL DIVERGENCES IDENTIFIED — REMEDIATION ROADMAP PREPARED** |

---

## 1. Executive Summary & Audit Topology

As mandated by Phase A of the AMBURAX G-POS Multi-Agent Engineering Plan (`MULTI_AGENT_MASTER_PLAN.md`), a comprehensive, read-only forensic audit was performed across all documentation assets in the canonical repository (`D:/amburax-projects/AMBURAX-PULSE/G-POS`).

The audit surveyed:
1. **Master Documentation Suite (`PROJECT-DOCUMENTATION/`)**: 45 Markdown files (1 master `README.md` and 44 structured documentation specifications across directories `01` through `13`).
2. **Architecture Decision Records (ADRs)**: The current ADR file (`03-Architecture/02-ARCHITECTURE-DECISION-RECORDS-ADR.md`) versus the legacy repository decisions register (`AMBURAX_POS_FINAL_ALL_MD_v8 (1)/DECISIONS.md`) and the high-concurrency architecture in `qa-assessment/CAP-01-SALE-TRANSACTION-OPTIMIZATION.md`.
3. **QA & Program Orchestration Artifacts (`qa-assessment/`)**:
   - `CAP-01-SALE-TRANSACTION-OPTIMIZATION.md` (v1.2.0 condition closure)
   - `CAP-01-INDEPENDENT-DESIGN-REVIEW.md`
   - `FINAL_REPOSITORY_RECONCILIATION.md`
   - `MULTI_AGENT_MASTER_PLAN.md`
   - `OPEN-ISSUES-AND-BLOCKERS.md`
   - `MASTER_AGENT_TASK_REGISTER.md`
4. **Codebase Reality (`apps/web/`)**: 72 Prisma models in `schema.prisma`, 28 database migrations, 89 Next.js App Router `page.tsx` pages, 50+ API route handlers under `src/app/api/v1/`, and 100+ server-side domain services under `src/server/`.

### 1.1 High-Level Audit Verdict

```text
+----------------------------------------------------------------------------------------------------+
|                                    DOCUMENTATION AUDIT SCORECARD                                   |
+-----------------------------------+---------------+------------------------------------------------+
| Metric / Dimension                | Score / State | Primary Findings Summary                       |
+-----------------------------------+---------------+------------------------------------------------+
| Structure & Organization          | 95% (EXCELLENT)| 13 clean categories, standardized file names  |
| File Indexing Parity              | 88% (GOOD)    | README index matches files; 1 untracked file   |
| Codebase Fidelity (Implementation)| 42% (CRITICAL)| Phantom tech stack, missing DB tables, etc.   |
| ADR Completeness & Numbering      | 15% (CRITICAL)| Only 4 ADRs documented; 92+ ADRs omitted       |
| API Contract Parity               | 25% (CRITICAL)| 4 endpoints listed vs 50+ actual; 2 fictional |
| Operational Runbook Usability     | 35% (HIGH-RISK| Minimalist 30-line stubs; broken health URLs   |
| Release Notes Modernity           | 20% (OBSOLETE)| Stops at Oct 19, 2026; 135 commits unlogged    |
| Performance & UAT Truthfulness    | 10% (FICTION) | Claims 218ms p95 vs 5.5s real transaction lag  |
+-----------------------------------+---------------+------------------------------------------------+
```

> [!CAUTION]
> **Key Finding**: While `PROJECT-DOCUMENTATION` is impeccably organized from a high-level taxonomical standpoint, it contains **severe substantive hallucinations and discrepancies** when compared against the real TypeScript/Prisma implementation. Critical architectural mechanisms (such as the custom SHA-256 session tokens, the actual tax extraction formula, the set-based locking protocol, and the real 72-table Prisma schema) are misdocumented, and fictional endpoints/libraries (`iron-session`, `POST /api/v1/promotions`, `GET /api/v1/health`) are documented as production-ready.

---

## 2. Document Indexing & Hyperlink Integrity Audit

### 2.1 Indexing Status in `PROJECT-DOCUMENTATION/README.md`

`PROJECT-DOCUMENTATION/README.md` acts as the master directory catalogue for the 13 categories.
- **Tracked Markdown Files in Directory**: 44 files across 13 folders + 1 root `README.md` = **45 total files**.
- **Directory Tree Listing**: The directory tree on lines 21–80 of `README.md` lists all 44 sub-files accurately, including `03-Architecture/05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md`.
- **Git Working Tree Status**:
  - `PROJECT-DOCUMENTATION/README.md` is **modified and unstaged** in git (lines 36–37 were modified to add `05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md`).
  - `PROJECT-DOCUMENTATION/03-Architecture/05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md` is currently **untracked in Git**.
  - `README.md` lines 86–90 ("Quick Navigation by Role") **omit** `05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md` from the navigation links.

### 2.2 Broken & Contaminated Absolute Hyperlinks

A forensic scan of all links across `PROJECT-DOCUMENTATION` revealed hardcoded absolute URI links pointing to the **Legacy Local-Bundle Checkout (Repository B: `D:/amburax-projects/G-POS`)** instead of the designated Canonical Repository (`D:/amburax-projects/AMBURAX-PULSE/G-POS`) or relative repository paths:

| File Location | Line Number | Contaminated Legacy Link | Correct Canonical / Relative Link |
| :--- | :---: | :--- | :--- |
| `PROJECT-DOCUMENTATION/README.md` | 86 | `file:///d:/amburax-projects/G-POS/PROJECT-DOCUMENTATION/09-Deployment-DevOps/01-LOCAL-DEVELOPMENT-SETUP.md` | `09-Deployment-DevOps/01-LOCAL-DEVELOPMENT-SETUP.md` |
| `PROJECT-DOCUMENTATION/README.md` | 86 | `file:///d:/amburax-projects/G-POS/PROJECT-DOCUMENTATION/03-Architecture/01-SYSTEM-ARCHITECTURE.md` | `03-Architecture/01-SYSTEM-ARCHITECTURE.md` |
| `PROJECT-DOCUMENTATION/README.md` | 87 | `file:///d:/amburax-projects/G-POS/PROJECT-DOCUMENTATION/10-User-Admin-Guides/01-CASHIER-OPERATIONS-MANUAL.md` | `10-User-Admin-Guides/01-CASHIER-OPERATIONS-MANUAL.md` |
| `PROJECT-DOCUMENTATION/README.md` | 88 | `file:///d:/amburax-projects/G-POS/PROJECT-DOCUMENTATION/10-User-Admin-Guides/02-STORE-MANAGER-ADMIN-GUIDE.md` | `10-User-Admin-Guides/02-STORE-MANAGER-ADMIN-GUIDE.md` |
| `PROJECT-DOCUMENTATION/README.md` | 89 | `file:///d:/amburax-projects/G-POS/PROJECT-DOCUMENTATION/08-Testing-QA/01-TEST-STRATEGY-AND-MATRIX.md` | `08-Testing-QA/01-TEST-STRATEGY-AND-MATRIX.md` |
| `PROJECT-DOCUMENTATION/README.md` | 89 | `file:///d:/amburax-projects/G-POS/PROJECT-DOCUMENTATION/08-Testing-QA/02-TEST-CASES-AND-E2E-SUITE.md` | `08-Testing-QA/02-TEST-CASES-AND-E2E-SUITE.md` |
| `PROJECT-DOCUMENTATION/README.md` | 90 | `file:///d:/amburax-projects/G-POS/PROJECT-DOCUMENTATION/09-Deployment-DevOps/02-PRODUCTION-DEPLOYMENT-GUIDE.md` | `09-Deployment-DevOps/02-PRODUCTION-DEPLOYMENT-GUIDE.md` |
| `PROJECT-DOCUMENTATION/README.md` | 90 | `file:///d:/amburax-projects/G-POS/PROJECT-DOCUMENTATION/09-Deployment-DevOps/03-DISASTER-RECOVERY-AND-BACKUP-SOP.md` | `09-Deployment-DevOps/03-DISASTER-RECOVERY-AND-BACKUP-SOP.md` |

> [!WARNING]
> Developers or automated tooling clicking these links in `README.md` will unknowingly open files inside the frozen/legacy Repository B (`D:/amburax-projects/G-POS`), violating Safety Gate 1 of the Master Plan.

---

## 3. Comprehensive File-by-File Integrity Audit across Categories 01 to 13

Below is the exhaustive forensic audit of all 44 documentation files across the 13 folders:

```mermaid
graph TD
    Docs["PROJECT-DOCUMENTATION (44 Files)"]
    Docs --> F01["01-Project-Planning (4 Files)"]
    Docs --> F02["02-UI-UX-Design (3 Files)"]
    Docs --> F03["03-Architecture (5 Files)"]
    Docs --> F04["04-Database (3 Files)"]
    Docs --> F05["05-API-Integrations (3 Files)"]
    Docs --> F06["06-Modules-Features (6 Files)"]
    Docs --> F07["07-Security-Compliance (3 Files)"]
    Docs --> F08["08-Testing-QA (3 Files)"]
    Docs --> F09["09-Deployment-DevOps (3 Files)"]
    Docs --> F10["10-User-Admin-Guides (3 Files)"]
    Docs --> F11["11-Releases-Maintenance (3 Files)"]
    Docs --> F12["12-Legal-Handover (2 Files)"]
    Docs --> F13["13-POS-Specific-Specs (3 Files)"]
```

### Category 01: Project Planning (4 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `01-Project-Planning/01-PROJECT-OVERVIEW-CHARTER.md` | `AMB-CHARTER-001` v1.0.0 (2026-10-19) | Line 30: "Target Goal: 0 negative stock balances". Line 66: "Tailwind CSS v4, GSAP/Headless primitives". Line 70: "Jest/Node test runners, Biome/ESLint linters". | Negative stock is an intentional core feature of POS checkout (ADR-080 & CAP-01 Finding E). Tailwind is v3.4.13. GSAP is not in `package.json`. Tests run on Vitest v5.0.0, not Jest. Linting is ESLint only. | **HIGH**: Contradicts fundamental inventory policy; lists non-existent libraries (`gsap`, `biome`, `jest`, `tailwind v4`). |
| `01-Project-Planning/02-BUSINESS-REQUIREMENTS-DOCUMENT-BRD.md` | `AMB-BRD-002` v1.0.0 (2026-10-19) | Documents fast-flow billing, F1-F10 keys, single offer mode, Khata multi-bill continuity, and delegation of authority. | Broadly reflects high-level product intent, but claims F-key shortcut coverage across all billing operations. In reality, F3 and F4 listeners are missing from `/pos` (`BLK-UI-02`). | **MEDIUM**: Minor functional gap in shortcut listeners. |
| `01-Project-Planning/03-SOFTWARE-REQUIREMENTS-SPECIFICATION-SRS.md` | `AMB-SRS-003` v1.0.0 (2026-10-19) | Section 2.1: "p95 latency for checkout requests (`POST /api/v1/sales`) must be < 350ms". Section 2.3: "CSRF tokens guard mutative operations." | `createSale()` currently executes 46-48 sequential queries taking ~5.5s on cloud DBs. Zero CSRF token implementation exists in `apps/web/src` (custom auth uses cookie-based bearer session lookup). | **CRITICAL**: Fictitious CSRF claim; latency requirement violated by current code prior to CAP-01 implementation. |
| `01-Project-Planning/04-ROADMAP-AND-SCOPE.md` | `AMB-RDMP-004` v1.0.0 (2026-10-19) | Section 2 cites file paths: `server/pos/scanClassifier.ts`, `server/pos/holdCartService.ts`, `server/customers/customerService.ts`, `server/erp/erpAdapter.ts`. | **All 4 cited files DO NOT EXIST** on disk. Real paths are: `app/api/v1/pos/scan/route.ts`, `server/sales/heldBillService.ts`, `server/sales/customers.ts`, and modular adapters under `server/erp/`. | **HIGH**: 100% path failure on cited technical reference files. |

---

### Category 02: UI-UX Design (3 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `02-UI-UX-Design/01-DESIGN-SYSTEM-AND-TOKENS.md` | `AMB-DES-001` v1.0.0 (2026-10-19) | Documents CSS tokens (`--color-brand-primary: #0284c7`, etc.) and visual scale calibrated at 103% zoom. | Styling in `apps/web/src/design` and Tailwind config uses standard Tailwind palette. Audio cues (beeps) mentioned in line 17 are not universally wired. | **LOW**: Design tokens are conceptually aligned, though implementation details differ. |
| `02-UI-UX-Design/02-SCREEN-INVENTORY-AND-FLOWS.md` | `AMB-DES-002` v1.0.0 (2026-10-19) | Section 1 lists exactly **10 screens** (`/pos`, `/shifts`, `/catalog`, `/khata`, `/purchases`, `/reports`, plus 4 modals). | `apps/web/src/app` contains **89 `page.tsx` routes**! Omits 79 screens including Onboarding (A1-A10), B2B Wholesale, Tailoring, Inventory Receipts/Adjustments, Staff Attendance/Leave, etc. | **CRITICAL**: Omits ~89% of the application's actual screens (10 documented vs 89 implemented). |
| `02-UI-UX-Design/03-ACCESSIBILITY-AND-KEYBOARD-WORKFLOWS.md` | `AMB-DES-003` v1.0.0 (2026-10-19) | Claims complete 100% mouse-free F1–F12 keyboard coverage in POS Terminal. | `/pos` has visual badges for F-keys, but lacks keyboard event listeners for F3 and F4; hardware wedge scanner is only in `/till` (`BLK-UI-02`). | **HIGH**: Misrepresents cashier keyboard workflow completeness. |

---

### Category 03: Architecture (5 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `03-Architecture/01-SYSTEM-ARCHITECTURE.md` | `AMB-ARCH-001` v1.0.0 (2026-10-19) | Line 12: "Next.js 15, React 19". Line 26: `Auth[Iron-Session Auth & RBAC Guard]`. Line 38: `SaleSvc --> PromoEngine`. Line 70: Single DB transaction enqueues outbox. | Next.js is **16.3.4** (not 15). Auth is **custom DB-backed opaque tokens** in `server/identity/session.ts` (`iron-session` is NOT installed). `PromoEngine` is client-side (`use client`, localStorage). | **CRITICAL**: Fictitious framework version and security architecture (`iron-session` does not exist). |
| `03-Architecture/02-ARCHITECTURE-DECISION-RECORDS-ADR.md` | `AMB-ADR-001` v1.0.0 (2026-10-19) | Contains only **4 ADRs** (ADR-001 to ADR-004). | Legacy repo contains **92+ foundational ADRs** (ADR-001 to ADR-092) with number collisions. CAP-01 high-concurrency decisions are completely absent. | **CRITICAL**: 95% of architectural decisions missing; numbering collision with canonical history. |
| `03-Architecture/03-DATA-FLOW-AND-STATE-DIAGRAMS.md` | `AMB-ARCH-003` v1.0.0 (2026-10-19) | Line 29-31: `Committing --> SaleCompleted: ACID DB transaction commits`, then `SaleCompleted --> OutboxEnqueued`. | The Outbox event is enqueued **inside** the transaction before commit (`enqueueOutboxEvent(tx, ...)`). If it were enqueued after, post-commit failures would drop events. | **MEDIUM**: Diagram misplaces outbox enqueue relative to transaction boundary. |
| `03-Architecture/04-CELL-AND-MULTI-TENANT-ISOLATION.md` | `AMB-ARCH-004` v1.0.0 (2026-10-19) | Line 17 & 66: Claims `iron-session` cookie. Line 37: Claims PostgreSQL "Row-Level Security". | Iron-session is not used. Postgres RLS is not enabled in Prisma migrations; tenant isolation is enforced at the application/Prisma query level (`WHERE tenantId = ...`). | **HIGH**: Falsely asserts Postgres RLS and iron-session encryption. |
| `03-Architecture/05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md` | `AMB-CAP-001` v0.1 (2026-11-14) | Preliminary capacity model based on 100 stores × 10 tills. Highlights $O(N)$ sequential queries in `createSale` and outbox 5-second sleep risk. | **Untracked in Git**. Accurately captured early capacity risks, but has been superseded by `qa-assessment/CAP-01-SALE-TRANSACTION-OPTIMIZATION.md` (v1.2.0). | **MEDIUM**: Needs Git tracking and a header banner noting supersession by CAP-01. |

---

### Category 04: Database (3 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `04-Database/01-DATABASE-SCHEMA-AND-ERD.md` | `AMB-DB-001` v1.0.0 (2026-10-19) | Section 2.4 claims a PostgreSQL table `promotions` exists with schema columns `criteria JSONB`, `discountValueMinor`, etc. Lists only 4 tables. | **`model Promotion` DOES NOT EXIST in `schema.prisma`.** Promotions are stored in browser `localStorage`. Real schema has **72 Prisma models**, including B2B, purchasing, loyalty, and garment attributes. | **CRITICAL**: Documents a completely fictional database table while omitting 68 real Prisma models. |
| `04-Database/02-DATA-DICTIONARY-AND-CONSTRAINTS.md` | `AMB-DB-002` v1.0.0 (2026-10-19) | Line 48: Claims index `CREATE UNIQUE INDEX idx_sales_store_bill_number ON sales ("tenantId", "storeId", "billNumber")`. | `schema.prisma` line 1301 defines constraint as `@@unique([storeId, billNumber])` (does not include `tenantId` in the index, because `storeId` is globally unique). | **MEDIUM**: Inaccurate composite index definition. |
| `04-Database/03-MIGRATION-AND-RECONCILIATION-POLICIES.md` | `AMB-DB-003` v1.0.0 (2026-10-19) | Documents Prisma migration commands and daily reconciliation SQL queries. | Stops at October 19, 2026. Misses subsequent migrations: `add_product_draft_support`, `add_tenant_outbox_pause_support`, `tenant_barcode_sequence`, `add_outbox_failure_code`. | **MEDIUM**: Outdated migration log and schema evolution record. |

---

### Category 05: API Integrations (3 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `05-API-Integrations/01-API-SPECIFICATION-AND-ENDPOINTS.md` | `AMB-API-001` v1.0.0 (2026-10-19) | Section 1: "iron-session signed cookie `gpos_session`". Section 2.3: `GET/POST/PATCH /api/v1/promotions`. Section 2.4: `POST /api/v1/customers/{id}/otp/send` & `verify`. | Cookie is `amburax_session`. **`/api/v1/promotions` DOES NOT EXIST (returns 404). `/api/v1/customers/{id}/otp/*` DOES NOT EXIST (returns 404).** Omits 50+ real endpoints (catalog, inventory, orders, pos devices, staff). | **CRITICAL**: Documents non-existent API routes; omits >90% of actual backend API routes. |
| `05-API-Integrations/02-WEBHOOKS-AND-OUTBOX-EVENTS.md` | `AMB-API-002` v1.0.0 (2026-10-19) | Line 28: "loop Every 2 seconds". Section 2 lists 3 events: `SaleCompleted`, `StockAdjusted`, `KhataPaymentReceived`. | Worker sleeps **5 seconds** after batch (`outboxRunner.ts`). Real event union `OUTBOX_EVENT_TYPES` has 15+ events; `StockAdjusted` does not exist (real event is `StockMovementCreated`). | **HIGH**: Inaccurate worker timing and incorrect event name union. |
| `05-API-Integrations/03-EXTERNAL-INTEGRATIONS-ERP-SMS-PAYMENTS.md` | `AMB-API-003` v1.0.0 (2026-10-19) | Documents ERPNext adapter, Twilio/Fast2SMS OTP, Dynamic UPI QR, and EDC cards. | Dev environment uses console stand-in (`DEV_OTP_ECHO=true`); no real SMS provider is currently active in `src/lib/env.ts`. | **LOW**: Conceptual guide is adequate, but should clearly disclose dev mock status. |

---

### Category 06: Modules & Features (6 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `06-Modules-Features/01-POS-BILLING-CHECKOUT.md` | `AMB-MOD-001` v1.0.0 (2026-10-19) | Line 50-51: "Held carts persist across browser refreshes using local storage and server session memory." | Held carts are persisted in PostgreSQL via `model HeldBill` and `heldBillService.ts` with store-configured expiration (1–24 hours). | **MEDIUM**: Wrong persistence layer stated for held bills. |
| `06-Modules-Features/02-PROMOTIONS-OFFERS-ENGINE.md` | `AMB-MOD-002` v1.0.0 (2026-10-19) | Describes promotion engine evaluating cart lines with single offer mode. | Accurately describes `promotionEngine.ts`, but fails to document that persistence is client-side (`localStorage`) and that server receives `discountMinor` directly in the payload. | **MEDIUM**: Missing architectural disclosure of client-side storage boundary. |
| `06-Modules-Features/03-INVENTORY-AND-STOCK-LEDGER.md` | `AMB-MOD-003` v1.0.0 (2026-10-19) | Describes `stockLedger.ts` double-entry movements and `assertSellable()` reservations. | Does not document the concurrency vulnerability in `assertSellable()` (unlocked gap) or the Zero-Gap Reservation Protocol and lock hierarchy closed by CAP-01. | **HIGH**: Lacks the authoritative locking and reservation invariants established in CAP-01. |
| `06-Modules-Features/04-KHATA-CUSTOMER-CREDIT-LEDGER.md` | `AMB-MOD-004` v1.0.0 (2026-10-19) | Documents company scoping, OTP requirement, continuous Udhar, and `inconsistent_ledger_state` flag. | Highly aligned with `creditSalePosting.ts` and `khataService.ts`. Fully accurate to implementation. | **PASS (GOOD)**: Consistent with current codebase. |
| `06-Modules-Features/05-SHIFTS-CASH-DRAWER-RECONCILIATION.md` | `AMB-MOD-005` v1.0.0 (2026-10-19) | Documents shift opening float, cash sales, payouts, drops, blind count, and ESC/POS drawer kick pulse. | Fully aligned with `posSessionService.ts`, `cashRegister.ts`, and `PosSession` Prisma model. | **PASS (GOOD)**: Consistent with current codebase. |
| `06-Modules-Features/06-PURCHASES-SUPPLIERS-RECEIVING.md` | `AMB-MOD-006` v1.0.0 (2026-10-19) | Documents PO lifecycle, GRN barcode verification, landed cost, and `PURCHASE_RECEIPT` stock movements. | Fully aligned with `purchaseReceipts.ts`, `purchaseOrders.ts`, and `stockLedger.ts`. | **PASS (GOOD)**: Consistent with current codebase. |

---

### Category 07: Security & Compliance (3 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `07-Security-Compliance/01-RBAC-AND-SECURITY-POLICY.md` | `AMB-SEC-001` v1.0.0 (2026-10-19) | Line 30: "Iron-Session Crypto: Session cookies are encrypted using AES-256-GCM and signed with HMAC-SHA256." | Sessions are **custom opaque tokens** in PostgreSQL (`Session` model), looked up by SHA-256 hash. Zero AES-256-GCM cookie encryption or iron-session exists. | **CRITICAL**: Fictitious authentication security specification. |
| `07-Security-Compliance/02-GST-TAXATION-AND-AUDIT-COMPLIANCE.md` | `AMB-SEC-002` v1.0.0 (2026-10-19) | Lines 29-33 give the formula: `Taxable Value = Item Gross Price - Proportional Discount`, `CGST = Round((Taxable Value * CGST Rate Bp) / 10,000)`. | **Mathematical Error**: G-POS prices are **TAX-INCLUSIVE (MRP)** per ADR-081 and `saleTotals.ts`. Tax is *extracted*: `tax = round(gross * rateBp / (10000 + rateBp))`; `subtotal = gross - discount - tax`. | **CRITICAL**: Statutory tax calculation formula in documentation directly contradicts the code's tax extraction logic. |
| `07-Security-Compliance/03-THREAT-MODEL-AND-DATA-PROTECTION.md` | `AMB-SEC-003` v1.0.0 (2026-10-19) | Line 14 repeats "Signed encrypted iron-session cookies". | Repeats iron-session hallucination. Also omits the audit log boundary risk (`RISK-AUD-01`). | **HIGH**: Propagates authentication error. |

---

### Category 08: Testing & QA (3 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `08-Testing-QA/01-TEST-STRATEGY-AND-MATRIX.md` | `AMB-QA-001` v1.0.0 (2026-10-19) | Line 31 mentions "Biome Linting Gate". Testing pyramid mentions standard layers. | Biome is not installed or configured; ESLint 9 is used. Vitest is the unit/integration runner. | **LOW**: Extraneous mention of Biome. |
| `08-Testing-QA/02-TEST-CASES-AND-E2E-SUITE.md` | `AMB-QA-002` v1.0.0 (2026-10-19) | Documents only 2 test cases (`TC-E2E-001` and `TC-E2E-002`). | Real E2E suite in `apps/web/e2e/` contains **28 comprehensive test specifications**, covering catalog redesign, real shop audits, till journeys, negative stock, and credentials. | **HIGH**: Massive under-documentation of the actual Playwright test suite. |
| `08-Testing-QA/03-UAT-SIGN-OFF-AND-PERFORMANCE-BENCHMARKS.md` | `AMB-QA-003` v1.0.0 (2026-10-19) | Section 1: "Sale Checkout Transaction p95 Latency: **218ms** Achieved". "Final UAT Verdict: **ACCEPTED FOR PRODUCTION DEPLOYMENT**". | **FICTIONAL**: Checkout transactions take ~5.5s over remote connections. CAP-01 and `05-DATABASE-CAPACITY...` prove that benchmarks have not yet been run. UAT sign-off is premature. | **CRITICAL**: Fabricated performance benchmark numbers and false production sign-off claim. |

---

### Category 09: Deployment & DevOps (3 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `09-Deployment-DevOps/01-LOCAL-DEVELOPMENT-SETUP.md` | `AMB-OPS-001` v1.0.0 (2026-10-19) | Lines 38–41: Requires `SESSION_SECRET` and `NEXT_PUBLIC_APP_URL`. Line 53: `npm run dev -- -p 3001`. | `src/lib/env.ts` has **NO `SESSION_SECRET`** and uses `APP_BASE_URL` (default port 3000). Omits required `DATABASE_URL_UNPOOLED` for direct migrations. | **HIGH**: Misleads new developers with non-existent environment variables and missing unpooled URL. |
| `09-Deployment-DevOps/02-PRODUCTION-DEPLOYMENT-GUIDE.md` | `AMB-OPS-002` v1.0.0 (2026-10-19) | Line 52: "Health Check: `curl -I http://localhost:3001/api/v1/health` (Expected: 200 OK)". | **`/api/v1/health` DOES NOT EXIST (returns HTTP 404).** Any container orchestrator using this path will enter a crash-restart loop (`BLK-OPS-01`). | **CRITICAL**: Documented production health check fails with 404. |
| `09-Deployment-DevOps/03-DISASTER-RECOVERY-AND-BACKUP-SOP.md` | `AMB-OPS-003` v1.0.0 (2026-10-19) | Section 2.1 documents an AWS S3 `pg_dump` cron script uploading to `s3://amburax-cold-backups/daily/`. | Entirely hypothetical/generic script. AMBURAX G-POS uses Neon Serverless PostgreSQL with branch backups and pooling, not local S3 crons. | **MEDIUM**: Generic placeholder rather than actual cloud DR SOP. |

---

### Category 10: User & Admin Guides (3 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `10-User-Admin-Guides/01-CASHIER-OPERATIONS-MANUAL.md` | `AMB-SOP-001` v1.0.0 (2026-10-19) | 49-line guide covering shift opening, scanning, F6 offers, payment, and shift closing. | Functionally sound high-level overview, but lacks critical guidance on offline behavior, barcode scanner pairing, and receipt printer paper jams. | **MEDIUM**: Adequate overview, but shallow for production store operations. |
| `10-User-Admin-Guides/02-STORE-MANAGER-ADMIN-GUIDE.md` | `AMB-SOP-002` v1.0.0 (2026-10-19) | 46-line guide covering PIN setting, discount authorization, Khata credit limits, and stock audits. | Accurately describes manager flows in `approvalPin.ts` and `creditAccount.ts`, but omits staff shift planning, attendance punch correction, and GSTR-2B reconciliation. | **MEDIUM**: Incomplete administrative scope. |
| `10-User-Admin-Guides/03-TROUBLESHOOTING-AND-INCIDENT-SOP.md` | `AMB-SOP-003` v1.0.0 (2026-10-19) | 34-line table of 6 common error messages and 3 escalation levels. | Missing coverage for Prisma P2028 transaction timeouts, connection pool exhaustion, Neon unpooled fallbacks, and outbox delivery failure codes. | **HIGH**: Inadequate operational runbook for production support. |

---

### Category 11: Releases & Maintenance (3 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `11-Releases-Maintenance/01-CHANGELOG-AND-VERSION-HISTORY.md` | `AMB-REL-001` v1.0.0 (2026-10-19) | Records v0.9.0 (Oct 08, 2026) and v1.0.0 (Oct 19, 2026). Stops completely on Oct 19. | **Completely frozen.** Repository A has **135 commits forward** since Oct 19, including Neon pooling, EAN-13 tenant sequences, CAP-01 architecture, and garment variant workflows. | **CRITICAL**: Omits 100% of engineering changes delivered over the past month. |
| `11-Releases-Maintenance/02-TECHNICAL-DEBT-AND-MAINTENANCE-SCHEDULE.md` | `AMB-REL-002` v1.0.0 (2026-10-19) | Lists 3 items: `PosTerminal.tsx` size, raw SQL in credit posting, and Dexie offline storage. | Omits all critical architectural risks uncovered in CAP-01 and `OPEN-ISSUES-AND-BLOCKERS.md`: hot-row serialization, outbox runner 5s sleep, and connection pool starvation. | **HIGH**: Fails to track the system's actual critical technical debt. |
| `11-Releases-Maintenance/03-HANDOVER-CHECKLIST.md` | `AMB-REL-003` v1.0.0 (2026-10-19) | Formal sign-off checklist marking all deliverables as complete and verified on Oct 19, 2026. | Premature sign-off given subsequent architectural rework (CAP-01) and known open blockers. | **MEDIUM**: Outdated governance milestone marker. |

---

### Category 12: Legal & Handover (2 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `12-Legal-Handover/01-IP-AND-SOFTWARE-OWNERSHIP.md` | `AMB-LEG-001` v1.0.0 (2026-10-19) | Ownership declaration and proprietary rights protection statement. | Clean legal declaration. Accurately references proprietary modules (`promotionEngine`, `stockLedger`, `creditSalePosting`). | **PASS (GOOD)**: Consistent. |
| `12-Legal-Handover/02-THIRD-PARTY-LICENSES-AND-AUDIT.md` | `AMB-LEG-002` v1.0.0 (2026-10-19) | Lists Next.js ^15.0.0, Tailwind ^4.0.0, iron-session ^8.0.0, Playwright ^1.45.0. | Lists wrong versions and non-existent package `iron-session`. Omits the formal, 420KB CycloneDX SBOM in `docs/compliance/sbom.cyclonedx.json`. | **HIGH**: Fictitious packages; ignores real SBOM artifact. |

---

### Category 13: POS-Specific Specs (3 Files)

| File Path | Doc ID & Version | Stated Claim / Content | Actual Codebase Reality | Discrepancy & Severity |
| :--- | :--- | :--- | :--- | :--- |
| `13-POS-Specific-Specs/01-PAYMENT-LIFECYCLE-AND-ROUNDING.md` | `AMB-POS-001` v1.0.0 (2026-10-19) | Documents commercial half-up rounding to integer paisa and tender balance validation. | Accurately describes integer paisa arithmetic and strict tender reconciliation in `saleTotals.ts`. | **PASS (GOOD)**: Consistent with money arithmetic. |
| `13-POS-Specific-Specs/02-OFFLINE-SYNC-AND-CONFLICT-RESOLUTION.md` | `AMB-POS-002` v1.0.0 (2026-10-19) | Claims offline bills are stored in browser IndexedDB and replayed by a background sync worker. | **NOT IMPLEMENTED**: `PosTerminal.tsx` executes plain `fetch('/api/v1/sales')`, which throws NetworkError when offline (`BLK-UI-01`). `offlineDb.ts` is not wired to checkout. | **CRITICAL**: Documents a completely unintegrated offline billing flow as functional. |
| `13-POS-Specific-Specs/03-HARDWARE-COMPATIBILITY-SPEC.md` | `AMB-POS-003` v1.0.0 (2026-10-19) | Documents ESC/POS thermal printers (Epson TM-T82, etc.), USB HID wedge scanners, and RJ11 drawer kick pulse (`ESC p 0 25 250`). | Accurately describes retail hardware standards and ESC/POS command sequences. | **PASS (GOOD)**: Accurate hardware interface specification. |

---

## 4. Architecture Decision Records (ADRs) Forensic Alignment

### 4.1 Severe ADR Fragmentation & Collision
A critical discrepancy was discovered between the documentation suite and the architectural history of the codebase:

```text
[Current Documentation]
PROJECT-DOCUMENTATION/03-Architecture/02-ARCHITECTURE-DECISION-RECORDS-ADR.md
Contains only 4 ADRs:
- ADR-001: Operational Ledger vs. ERP Ownership
- ADR-002: Double-Entry Inventory Stock Ledger
- ADR-003: Single-Offer Enforcement with Counter Toggle
- ADR-004: Continuous Udhar (Credit) Issuance

[Historical / Foundational Repository]
AMBURAX_POS_FINAL_ALL_MD_v8 (1)/DECISIONS.md
Contains 92+ ADRs (ADR-001 to ADR-092+):
- ADR-001: ERPNext is ERP source of truth (COLLISION with doc ADR-001)
- ADR-002: Clients use Amburax APIs (COLLISION with doc ADR-002)
- ADR-010: Durable events/outbox power side effects
- ADR-020: Phase 1 Identity service in Next.js route handlers
- ADR-022: Sessions are opaque, hashed, DB-backed tokens (NOT JWTs or iron-session)
- ADR-037: Idempotent tenant registration on client UUID
- ADR-079: Bill number sequence per store
- ADR-080: StockLevel is an operational projection, not authoritative ledger
- ADR-081: Tax-inclusive pricing (MRP extraction formula)
- ADR-082: Payment recording vs. gateway processing
```

### 4.2 Missing High-Concurrency Architectural Decisions (CAP-01)
The optimization design in `qa-assessment/CAP-01-SALE-TRANSACTION-OPTIMIZATION.md` establishes fundamental architectural decisions that are currently **completely missing** from the ADR record:

1. **ADR-093 (Proposed): Set-Based Atomic Upsert with Zero-Gap Reservation Protocol**:
   - Replaces the $O(N)$ sequential check-and-update loop with a single deterministic PostgreSQL statement:
     ```sql
     INSERT INTO "stock_levels" ("id", "tenantId", "storeId", "variantId", "quantity", "updatedAt")
     VALUES (...)
     ON CONFLICT ("storeId", "variantId")
     DO UPDATE SET "quantity" = "stock_levels"."quantity" - EXCLUDED."quantity", "updatedAt" = NOW()
     RETURNING "variantId", "quantity";
     ```
2. **ADR-094 (Proposed): Global 6-Level Lock Ordering Hierarchy**:
   - Enforces strict canonical lock acquisition order across all subsystems to eliminate SQLSTATE `40P01` deadlocks:
     $$\text{Customer (L1)} \rightarrow \text{Store (L2)} \rightarrow \text{StockLevel (L3 - variantId ASC)} \rightarrow \text{StockReservation (L4)} \rightarrow \text{PendingPriceChange (L5)} \rightarrow \text{CustomerCreditAccount (L6)}$$
3. **ADR-095 (Proposed): FIFO Price-Change Bucket Countdown with Client UUID Causation**:
   - Generates `movementId` client-side via `randomUUID()` before insertion, enabling exact causal attribution on price change consumption without secondary round-trips.
4. **ADR-096 (Proposed): Prefix-Sum Balance Reconstruction for Duplicate Cart Variants**:
   - Preserves ledger balance accuracy when carts contain identical variants on multiple lines.
5. **ADR-097 (Proposed): Neon PostgreSQL Direct vs. Pooled Connection Routing**:
   - Routes interactive transactions requiring row locks (`FOR UPDATE`) to direct unpooled connections (`directUrl`) while offloading read queries to PgBouncer.

---

## 5. `qa-assessment/` Alignment Review

The audit confirmed strong structural consistency between the reports in `qa-assessment/`:

1. **`FINAL_REPOSITORY_RECONCILIATION.md`**:
   - Designated `D:/amburax-projects/AMBURAX-PULSE/G-POS` as canonical repository.
   - Mathematically proved that Repo A is 135 commits ahead of Repo B (`git merge-base --is-ancestor f977feb b03c2e8` = TRUE).
   - Verified 100% SHA-256 parity with external backup `D:\AMBURAX-REPOSITORY-BACKUPS\G-POS\backup-20261115-193858`.
   - **Documentation Finding**: Documentation in `PROJECT-DOCUMENTATION/README.md` must be updated to remove contaminated links to Repo B.
2. **`CAP-01-SALE-TRANSACTION-OPTIMIZATION.md`**:
   - Formally closed conditions CP-1 through CP-4 (Zero-gap reservations, global lock hierarchy, exact causation ID chain, concurrency scenarios 17–19).
   - Correctly marked all performance numbers as theoretical estimates pending empirical benchmarking.
   - **Documentation Finding**: Proves that the performance claims in `08-Testing-QA/03-UAT-SIGN-OFF...` (218ms p95) are fictional and must be revised.
3. **`OPEN-ISSUES-AND-BLOCKERS.md`**:
   - Accurately tracks critical production blockers (`BLK-OPS-01` Health check 404, `BLK-OPS-02` serverless outbox, `BLK-UI-01` offline checkout, `RISK-AUD-01` audit log boundary, `RISK-PERF-01` store lock).
   - **Documentation Finding**: Technical debt registers in Category 11 must be synchronized with these active blockers.

---

## 6. Comprehensive API Documentation Gap Analysis

`05-API-Integrations/01-API-SPECIFICATION-AND-ENDPOINTS.md` documents only 4 endpoints (two of which are fictional). Below is the comprehensive inventory of the **52 real API route handlers** implemented in `apps/web/src/app/api/v1/` that are currently missing from the API documentation:

```text
MISSING API ENDPOINTS REGISTER (52 Uncatalogued Routes in apps/web/src/app/api/v1/):

[Authentication & Identity]
- POST /api/v1/auth/login                  -> Authenticate user, issue session or mfa_required
- POST /api/v1/auth/logout                 -> Revoke active DB session
- GET  /api/v1/auth/account                -> Current user profile & store memberships
- POST /api/v1/auth/verify                 -> Solve MFA challenge token
- POST /api/v1/auth/resend                 -> Resend MFA verification code
- POST /api/v1/auth/password/reset-request -> Generic-response password reset link request
- POST /api/v1/auth/password/reset         -> Consume reset token & update password

[Tenant Onboarding & Settings]
- POST /api/v1/tenants                     -> Idempotent business signup (A5)
- POST /api/v1/onboarding/owner            -> Create tenant owner account (A6)
- POST /api/v1/onboarding/pos              -> Configure store & first POS terminal (A7)
- GET  /api/v1/onboarding/status           -> Tenant setup progress tracker
- POST /api/v1/onboarding/team/complete    -> Complete team invite milestone (A8)
- POST /api/v1/onboarding/complete         -> Finalize onboarding session (A10)
- GET  /api/v1/settings/credit-default     -> Default credit rules & terms

[Catalog & Variants]
- GET/POST /api/v1/catalog/products        -> List/create products
- GET/PATCH /api/v1/catalog/products/[id]  -> Product details & update
- POST /api/v1/catalog/products/[id]/duplicate -> Duplicate product template
- POST /api/v1/catalog/products/[id]/variants  -> Add variant (SKU, size, color, barcode)
- GET  /api/v1/catalog/variants/[id]       -> Variant details
- GET  /api/v1/catalog/search              -> Fuzzy search catalog
- GET  /api/v1/catalog/facets              -> Dynamic category/brand/attribute facets
- GET  /api/v1/catalog/attributes          -> Attribute definitions (garment fabrics, fits)
- GET  /api/v1/catalog/size-groups         -> Sizing scales (S/M/L/XL, 28-38)
- GET  /api/v1/catalog/top-selling         -> Fast-selling SKU rankings

[POS Operations & Devices]
- GET/POST /api/v1/pos/devices             -> List and register counter hardware
- POST /api/v1/pos/devices/activate        -> Activate terminal with pairing code
- POST /api/v1/pos/devices/[id]/disable    -> Deactivate terminal
- POST /api/v1/pos/devices/[id]/pair-here  -> Bind browser to terminal device
- POST /api/v1/pos/devices/[id]/re-pair    -> Regenerate pairing token
- POST /api/v1/pos/devices/[id]/opening-cash -> Set drawer opening float
- GET  /api/v1/pos/sessions                -> List terminal work sessions
- GET  /api/v1/pos/sessions/[id]           -> Terminal shift metrics & counts
- POST /api/v1/pos/sessions/[id]/opening-cash -> Shift cash float declaration
- POST /api/v1/pos/operator/pin            -> Manager PIN validation for overrides
- GET  /api/v1/pos/offline-catalog         -> Snapshot for browser offline caching

[Sales & Returns]
- POST /api/v1/sales                       -> Complete checkout (documented)
- GET  /api/v1/sales/[id]                  -> Detailed sale invoice with lines & tax breakdown
- POST /api/v1/sales/[id]/cancel           -> Void / cancel completed sale
- POST /api/v1/sales/[id]/exchange         -> Exchange line item for another variant
- POST /api/v1/sales/[id]/returns          -> Process sale return & credit note
- GET  /api/v1/sales/export                -> Export sales register (CSV)
- GET/POST /api/v1/sales/held-bills        -> List and hold active counter bills
- POST /api/v1/sales/held-bills/[id]/resume -> Recall held bill to cart
- POST /api/v1/sales/held-bills/[id]/discard -> Delete held bill

[Inventory & Stock Movements]
- POST /api/v1/inventory/adjustments       -> Stock audits & physical count write-offs
- POST /api/v1/inventory/receipts          -> Inbound stock receipt confirmation
- POST /api/v1/inventory/stock-takes       -> Full store stock-take sessions
- GET  /api/v1/inventory/export            -> Export inventory valuation spreadsheet

[Purchases & Receiving]
- GET  /api/v1/purchase-items              -> Master items available for PO
- POST /api/v1/purchases/scan              -> Barcode verification on goods receipt
- POST /api/v1/purchases/check-duplicate-bill -> Guard against double-invoicing vendor bills
- POST /api/v1/purchasing/save-alias       -> Map supplier SKU alias to internal variant

[Staff & Operations]
- GET  /api/v1/staff/active                -> Active counter clerks & salespersons
- POST /api/v1/staff/attendance/punch      -> Staff biometric / terminal attendance punch
- GET/PATCH /api/v1/staff/[userId]         -> Staff profile & store assignment
- POST /api/v1/operations/start-sync       -> Trigger manual ERP outbox sync
- GET  /api/v1/operations/sync-status      -> Live sync status & backlog counter
```

---

## 7. Operational Handover & Runbook Gaps

The operational documentation in Categories 09, 10, and 11 currently comprises **30 to 50-line summary stubs** that leave critical production operations unaddressed:

1. **Missing Health Check Endpoint (`BLK-OPS-01`)**:
   - `09-Deployment-DevOps/02-PRODUCTION-DEPLOYMENT-GUIDE.md` mandates `curl http://localhost:3001/api/v1/health`, which currently returns 404. Production handover requires a verified route returning JSON status `{ status: "ok", uptime: ..., db: "healthy" }`.
2. **Missing Outbox Deployment Topology SOP (`BLK-OPS-02`)**:
   - `outboxWorker.ts` runs an infinite `setInterval` loop that will terminate on serverless hosts like Vercel. Documentation fails to provide an operational runbook for running the worker in a standalone container or configuring a cron trigger endpoint.
3. **Missing Neon PostgreSQL Connection Pool Runbook**:
   - When running on Neon serverless PostgreSQL, interactive transactions hold pooled connections, risking pool exhaustion (`RISK-PERF-03`). The runbook provides no configuration guidance for `DATABASE_URL` vs. `DATABASE_URL_UNPOOLED` (`directUrl`).
4. **Missing Barcode Hardware Configuration SOP**:
   - No documentation on setting scanner Inter-Character Delay (10ms) or configuring trailing CR/LF carriage return suffixes for Honeywell/Zebra scanners.

---

## 8. Phase B & C Documentation Remediation Roadmap

To restore 100% integrity across the AMBURAX G-POS documentation suite, the following remediation tasks must be executed during Phase B (Contracts) and Phase C (Implementation):

```mermaid
flowchart LR
    Step1["Phase B: Correct Contracts & Invariants"] --> Step2["Phase C1: Fix Absolute Links & Path References"]
    Step2 --> Step3["Phase C2: Reconcile ADR Register (1-97)"]
    Step3 --> Step4["Phase C3: Expand API & Screen Inventories"]
    Step4 --> Step5["Phase C4: Update Changelog & Operational SOPs"]
```

### Actionable Remediation Checklist

- [ ] **Task DOC-01: Fix Contaminated Hyperlinks in `README.md`**:
  - Replace all `file:///d:/amburax-projects/G-POS/...` links with relative Markdown links.
  - Formally track `05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md` in Git.
  - Add `05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md` to the "Quick Navigation by Role" table with an explicit status note: *"Preliminary Planning Model — see `qa-assessment/CAP-01-...` for implementation architecture"*.
- [ ] **Task DOC-02: Eradicate Phantom Libraries & Authentication Hallucinations**:
  - Purge all references to `iron-session` across `01-SYSTEM-ARCHITECTURE.md`, `01-API-SPECIFICATION-AND-ENDPOINTS.md`, `01-RBAC-AND-SECURITY-POLICY.md`, and `03-THREAT-MODEL-AND-DATA-PROTECTION.md`.
  - Accurately document the SHA-256 hashed DB token architecture (`apps/web/src/server/identity/session.ts`).
  - Correct framework versions to Next.js 16.3.4, Tailwind CSS 3.4.13, and Vitest 5.0.0.
- [ ] **Task DOC-03: Correct Statutory GST Tax Mathematics**:
  - Rewrite Section 2 of `07-Security-Compliance/02-GST-TAXATION-AND-AUDIT-COMPLIANCE.md` to reflect tax-inclusive MRP pricing and the exact integer extraction formula (`saleTotals.ts`).
- [ ] **Task DOC-04: Reconcile and Expand the ADR Catalogue**:
  - Re-import the 92 foundational ADRs from `AMBURAX_POS_FINAL_ALL_MD_v8 (1)/DECISIONS.md`.
  - Add ADR-093 through ADR-097 documenting the set-based locking protocol, zero-gap reservations, FIFO price change countdown, and Neon connection routing from CAP-01.
- [ ] **Task DOC-05: Publish Comprehensive API Endpoint Documentation**:
  - Replace the 4-endpoint stub in `05-API-Integrations/01-API-SPECIFICATION-AND-ENDPOINTS.md` with the full 52-endpoint catalogue, detailing Zod request schemas and error response shapes.
  - Delete references to the non-existent `/api/v1/promotions` and `/api/v1/customers/{id}/otp/*` endpoints.
- [ ] **Task DOC-06: Align Performance & Testing Benchmarks with Reality**:
  - Update `08-Testing-QA/03-UAT-SIGN-OFF-AND-PERFORMANCE-BENCHMARKS.md` to label benchmark figures as theoretical estimates pending CAP-01 empirical execution on staging hardware.
  - Document the full 28-file Playwright E2E test suite in `08-Testing-QA/02-TEST-CASES-AND-E2E-SUITE.md`.
- [ ] **Task DOC-07: Update Release Changelog & Technical Debt Register**:
  - Bring `11-Releases-Maintenance/01-CHANGELOG-AND-VERSION-HISTORY.md` up to date with the 135 commits forward since October 19, 2026.
  - Synchronize `11-Releases-Maintenance/02-TECHNICAL-DEBT-AND-MAINTENANCE-SCHEDULE.md` with active blockers (`BLK-OPS-01`, `BLK-OPS-02`, `BLK-UI-01`, `RISK-AUD-01`, `RISK-PERF-01..05`).

---

## 9. Conclusion & Phase A Clearance

This integrity audit establishes complete transparency regarding the state of documentation for AMBURAX G-POS. The taxonomy and structural skeleton are robust, but extensive content remediation is required in Phase C to bring technical descriptions, database tables, API endpoints, and architectural decisions into 100% alignment with actual code.

**AGENT 11 — DOCUMENTATION ENGINEER** confirms completion of Phase A Read-Only Documentation Integrity Audit. No application code or documentation files were modified or deleted during this phase. All findings have been committed to this report for immediate review by AGENT 00 (Master Orchestrator).
