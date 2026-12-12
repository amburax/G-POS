# AMBURAX G-POS — Code Quality & Architecture Audit Report
## Phase A Read-Only Forensic Architecture and Code Health Assessment

| Field | Value |
| :--- | :--- |
| **Document Reference** | `AMB-QA-ARCH-009` |
| **Audit Date** | 2026-11-17T01:45:00+05:30 |
| **Authority** | AGENT 09 — CODE QUALITY ARCHITECT |
| **Target System** | AMBURAX G-POS (`apps/web` — Next.js 16.3.4 / React 19.0.0 / Prisma 5.20.0 / TypeScript 5.6.2) |
| **Canonical Repository Root** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Base Commit SHA** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` (`feature/garment-product-flow`) |
| **Status** | **COMPLETE — VERIFIED — PHASE A READ-ONLY** |

---

## 1. Executive Summary & Architecture Verdict

A comprehensive, read-only code quality and architecture audit was performed across the canonical AMBURAX G-POS repository (`D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web`). The assessment covered TypeScript type safety, Next.js 16 App Router architectural boundaries, service-layer isolation, transactional atomicity, module dependency graphs, and codebase hygiene.

### Quality Verdict: **CONDITIONAL PASS WITH CRITICAL ARCHITECTURAL DEFECTS**

The codebase exhibits rigorous fundamentals in low-level money arithmetic (`saleTotals.ts` integer minor units, basis points GST) and has strict TypeScript flags (`strict: true`, `noUncheckedIndexedAccess: true`), resulting in **0 compile errors on `tsc --noEmit`**.

However, the architecture suffers from **seven critical structural defects** that present severe operational, performance, and financial audit risks under retail store concurrency:

1. **Transaction Boundary Leak (Financial & Audit Risk - CRITICAL):** `writeAuditLog()` is invoked **after** interactive transactions commit in `saleService.ts` (line 782), `saleCancelService.ts` (line 161), and `exchangeService.ts` (line 190). If audit insertion fails or network resets, transactions are committed with missing or orphaned audit records. The available atomic helper `writeAuditLogTx(tx, ...)` is completely unused in core checkout.
2. **Terminal Architecture Schism & UI Monolith (Performance & Maintainability - HIGH):**
   - Two competing, diverging POS implementations coexist: `/pos` (garment POS) vs `/till` (general retail POS workspace).
   - `/pos` is powered by `PosTerminal.tsx`, a **3,689 LOC monolith** containing **62 state/ref declarations** and **15 `useEffect` hooks**, with unmemoized handlers triggering massive component tree re-renders on every keystroke or barcode scan.
   - Design tokens diverge radically: `/till` uses 136 standard `amb-*` design system tokens; `/pos` relies on 44 tokens mixed with ad-hoc Tailwind palettes (`stone-*`, `slate-*`, `amber-*`, `emerald-*`).
3. **Action Taxonomy Fragmentation (Auditability Risk - MEDIUM):** 148 distinct, unconstrained raw string action literals are scattered across 55+ files with zero TypeScript enum or union enforcement, compromising audit log indexing and SIEM integration.
4. **Environment Schema Bypass & Configuration Drift (Reliability - HIGH):** `src/lib/env.ts` defines a strict Zod schema, but at least 20+ direct `process.env` calls bypass validation across AI, commerce, and notification subsystems. A glaring unit mismatch exists between `.env.example` (`ONBOARDING_SESSION_TTL_HOURS="48"`) and `src/lib/env.ts` (`ONBOARDING_SESSION_TTL_MINUTES`, defaulting to 30 minutes).
5. **Architectural Boundary Violations (Client vs Server - MEDIUM):**
   - 117 of 227 TSX files in `src/app` (51.5%) declare `"use client"`.
   - `src/server/promotions/promotionsStore.ts` contains `"use client"` and reads `window.localStorage` inside `src/server/`.
   - Static client import of `xlsx` in `ImportClient.tsx` bloats client bundles with ~7.5MB of spreadsheet parsing logic.
6. **Direct Database Access Bypassing Service Layer (Modularity - HIGH):** 17 API routes in `src/app/api/v1/` directly query `db.*` (Prisma) instead of delegating to domain service handlers.
7. **Mutual Circular Module Dependency (Architecture - MEDIUM):** `src/server/events/publisher.ts` and `src/server/erp/outboxPublisher.ts` form a tight circular import, coupling the core messaging abstraction to 12 heavy ERP adapter implementations.

---

## 2. Summary Scorecard

| Area | Rating | Status | Key Metric / Finding |
| :--- | :---: | :---: | :--- |
| **TypeScript Strictness** | **A-** | **PASSED** | `tsc --noEmit` exits 0; `strict: true`, `noUncheckedIndexedAccess: true`. |
| **Type Safety Hygiene** | **C+** | **DEFECTS** | 59 `any` in production; 87 `as any` across repo; unconstrained `action: string`. |
| **Transaction Atomicity** | **D** | **CRITICAL** | `writeAuditLog` called outside `db.$transaction` in sales, cancels, exchanges. |
| **Component Architecture** | **D** | **HIGH RISK** | `PosTerminal.tsx` is 3,689 LOC; 62 state/refs, 15 effects; dual `/pos` vs `/till` schism. |
| **Client / Server Isolation**| **C** | **DEFECTS** | 51.5% Client Components; `promotionsStore.ts` has `"use client"` in `src/server/`. |
| **Service Layer Separation** | **C-** | **LEAKY** | 17 API routes execute raw `db.*` queries directly. |
| **Configuration Safety** | **C** | **DRIFT** | Direct `process.env` in 20+ locations; TTL hours vs minutes discrepancy. |
| **Dependency Graphs** | **B-** | **DEFECT** | 1 circular dependency cycle (`publisher.ts` <-> `outboxPublisher.ts`). |
| **Repository Hygiene** | **D** | **CLUTTERED** | 27 loose one-off root debug scripts; 0-byte dump files. |

---

## 3. TypeScript Strictness & Type Safety Evaluation

### 3.1 Compiler Configuration (`tsconfig.json`)

The workspace compiler configuration enforces industry-standard strictness:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": false,
    "skipLibCheck": true,
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "forceConsistentCasingInFileNames": true,
    "noEmit": true,
    "moduleResolution": "bundler",
    "paths": {
      "@/*": ["./src/*"]
    }
  }
}
```

- **Diagnostic Execution:** `npm run typecheck` (`tsc --noEmit`) executes cleanly with **0 compiler errors**.
- **Indexing Safety:** `noUncheckedIndexedAccess: true` ensures array index access produces `T | undefined`, preventing undefined member crashes.

### 3.2 `any` and `as any` Type Escape Hatches

A global inspection of type assertions revealed **59 `any` occurrences in production source** and **87 `as any` assertions across the repository**:

```
Total occurrences of 'as any' in src/: 87
Production source 'any' occurrences (excluding test files): 59
```

#### Top Concentration of `as any` in Production Source:
1. `apps/web/src/components/catalog/ProductDetailPanel.tsx`: 5 instances (casting dynamic attribute values and variant records)
2. `apps/web/src/app/(app)/settings/security/permissions/actions.ts`: 4 instances (casting Prisma permission matrix inputs)
3. `apps/web/src/app/(app)/pos/RetrieveBillModal.tsx`: 3 instances (casting held bill line JSON structures)
4. `apps/web/src/app/(app)/settings/security/advanced/actions.ts`: 2 instances (casting session security config)
5. `apps/web/src/client/hardware/escpos.ts`: 2 instances (raw Uint8Array byte manipulation)
6. `apps/web/src/app/(app)/pos/PosTerminal.tsx`: line 1043 (casting catalog product hit payload)

```typescript
// Example from PosTerminal.tsx:1043
const foundVariant = (product.variants as any[])?.find(
  (v: any) => v.barcode === scanCode || v.sku === scanCode
);
```
> **Risk:** Bypassing TypeScript on variant lookups in the POS critical path risks runtime `TypeError` when catalog payloads vary.

### 3.3 Action Taxonomy Fragmentation (148 Distinct Literals)

In `src/server/identity/audit.ts`:
```typescript
export interface AuditLogParams {
  tenantId?: string;
  userId?: string;
  action: string; // <-- UNCONSTRAINED STRING PRIMITIVE
  correlationId: string;
  metadata?: Record<string, unknown>;
}
```

Because `action` is typed as a generic `string`, developers across 55+ files have invented **148 distinct string actions** with inconsistent naming conventions:

| Casing Convention | Examples Found in Codebase | Count |
| :--- | :--- | :---: |
| **PascalCase** | `"SaleCompleted"`, `"SaleCancelled"`, `"CustomerCreated"`, `"StoreCreated"` | 64 |
| **SCREAMING_SNAKE_CASE** | `"TENANT_CREATED"`, `"PAYMENT_RECEIVED"`, `"STOCK_ADJUSTED"` | 38 |
| **snake_case** | `"item_scanned"`, `"shift_opened"`, `"till_reconciled"` | 27 |
| **kebab-case / dot.case** | `"auth.login"`, `"cash-drawer.opened"` | 19 |

> **Audit Impact:** Without a unified `AuditAction` enum or discriminated union, compliance queries, fraud detection filters, and external audit exports cannot reliably aggregate events without maintaining an error-prone regex mapping table.

### 3.4 ESLint 9 Configuration & Compliance

`apps/web/eslint.config.mjs` configures the ESLint 9 flat configuration:
```javascript
import next from "eslint-config-next/core-web-vitals";
const config = [
  {
    ignores: [".next/**", "node_modules/**", "next-env.d.ts", "*.tsbuildinfo"],
  },
  ...next,
];
export default config;
```
- **Finding:** While configuration is valid flat-config, running `npm run lint` (`eslint .`) on Windows stalls during directory walks due to unconstrained globbing over non-source directories (e.g., `artifacts/`, `screenshots/`, `test-results/`).
- **Remediation:** Update `ignores` to explicitly exclude all test artifact, dump, and documentation directories.

---

## 4. Architecture Boundaries & Domain Modularity

```mermaid
flowchart TB
    subgraph ClientLayer["Client Layer ('use client') - 117 Files"]
        POS["/pos (PosTerminal.tsx)\n3,689 LOC Monolith\n62 State/Refs | 15 Effects\nAd-hoc Tailwind Styles"]
        TILL["/till (TillWorkspace.tsx)\nModular Architecture\nuseTill Hook\n136 amb-* Tokens"]
        IMPORT["ImportClient.tsx\nStatic xlsx (7.5MB)"]
    end

    subgraph ServerClientLeak["Architectural Leaks"]
        PROMO["server/promotions/promotionsStore.ts\n('use client' in server directory)"]
        TOTALS["server/sales/saleTotals.ts\n(Pure Math imported into Client)"]
    end

    subgraph ServiceLayer["Service Layer (apps/web/src/server)"]
        SALE_SVC["saleService.ts\nCheckout Orchestration"]
        CANCEL_SVC["saleCancelService.ts"]
        EXCH_SVC["exchangeService.ts"]
    end

    subgraph DB["Database (Prisma / PostgreSQL 16)"]
        TX["db.$transaction(tx => { ... })"]
        AUDIT_TX["tx.auditLog.create (writeAuditLogTx)\nUNUSED IN CHECKOUT"]
        AUDIT_STANDALONE["db.auditLog.create (writeAuditLog)\nCALLED POST-COMMIT!"]
    end

    POS --> TOTALS
    POS --> PROMO
    SALE_SVC --> TX
    TX -->|1. Commit Sale| DB
    SALE_SVC -.->|2. Non-Atomic Call After Commit| AUDIT_STANDALONE
```

### 4.1 The `PosTerminal.tsx` Monolith

Located at `apps/web/src/app/(app)/pos/PosTerminal.tsx`, this component represents the largest single point of fragility in the frontend codebase:
- **Length:** 3,689 Lines of Code (178 KB).
- **State Footprint:** **62 state and ref declarations** (`useState` + `useRef`).
- **Side Effect Footprint:** **15 `useEffect` hooks**.
- **Component Complexity:** Manages cart lines, item barcode search, customer picker, held bills, discounts, payments, staff PIN modals, thermal printing, digital QR codes, offline syncing, sound feedback, and keyboard shortcuts in a single unseparated file.
- **Render Cascade:** Crucial callbacks such as `handleScan()`, `handleQuantityChange()`, and `handlePaymentSubmit()` are defined as unmemoized inline functions that re-instantiate on every keystroke, forcing all child modals and table rows to re-render.

### 4.2 The Dual Terminal Route Schism: `/pos` vs `/till`

A major architectural divergence was discovered between two parallel terminal interfaces:

| Characteristic | `/pos` Route (`src/app/(app)/pos/`) | `/till` Route (`src/app/(app)/till/`) |
| :--- | :--- | :--- |
| **Target Workload** | Garment / Retail Apparel Counter POS | Generic Retail Cash Till Workspace |
| **Component Pattern** | Monolithic (`PosTerminal.tsx` — 3,689 LOC) | Modular (`TillWorkspace.tsx` + 10 subcomponents) |
| **State Management** | Internal component state (62 hooks) | Encapsulated custom hook (`useTill.ts` — 15KB) |
| **Subcomponents** | `CustomerPicker`, `RetrieveBillModal`, `ApplyOfferModal`, `SalesPersonModal`, `LineDiscountModal` | `BillPanel`, `ScanBar`, `PaymentPanel`, `CompletionPanel`, `OperatorBar`, `StatusRail` |
| **Design Tokens** | **44 `amb-*` tokens**; uses ad-hoc Tailwind colors (`stone-*`, `slate-*`, `amber-*`, `emerald-*`) | **136 `amb-*` tokens**; strictly adheres to design system primitives (`primitives.tsx`) |
| **Keyboard Interaction**| Full F1-F12 keyboard map with action overlay | Basic shortcut binding |

> **Architectural Conflict:** Two independent engineering streams created diverging solutions for the same business capability. Maintaining both introduces duplicate defect surfaces, conflicting bug fixes, and dual training requirements for store personnel.

### 4.3 Client vs Server Component Boundaries (Next.js 16)

- **Client Component Overuse:** Out of 227 TSX files in `src/app`, **117 files (51.5%)** declare `"use client"`. Many top-level pages that could leverage React Server Components for data fetching are marked as client components, performing client-side `fetch` in `useEffect` and causing hydration delays.
- **Server Directory Leak:** `apps/web/src/server/promotions/promotionsStore.ts` starts with `"use client";`, accesses `window.localStorage`, and registers DOM window event listeners. Having client-side state hooks inside `src/server/*` violates the basic directory separation contract.
- **Client Import of Server Math:** `PosTerminal.tsx` directly imports `computeSaleTotals` and `formatMinor` from `@/server/sales/saleTotals`. While `saleTotals.ts` contains pure functions today, keeping shared domain math in `src/server/` risks accidental server-only dependency leakage.

### 4.4 Environment Schema Bypass & Drift (`src/lib/env.ts`)

`apps/web/src/lib/env.ts` provides a 77-line Zod schema. However:
1. **Direct `process.env` Bypass:** 20+ occurrences of direct `process.env.*` access exist across production code:
   - `src/server/ai/aiKey.ts`: `process.env.ANTHROPIC_API_KEY`, `process.env.OPENAI_API_KEY`
   - `src/server/commerce/crypto.ts`: direct encryption key retrieval
   - `src/server/identity/notifier.ts`: `process.env.SMS_GATEWAY_PROVIDER`, `process.env.EMAIL_PROVIDER`
   - `src/app/api/v1/commerce/flipkart/webhook/route.ts`: `process.env.FLIPKART_WEBHOOK_SECRET`
   - `src/middleware.ts`: direct `process.env.APP_BASE_URL`
2. **Configuration Unit Mismatch (Dangerous):**
   - `.env.example` line 25: `ONBOARDING_SESSION_TTL_HOURS="48"`
   - `src/lib/env.ts` line 43: `ONBOARDING_SESSION_TTL_MINUTES: z.coerce.number().int().positive().default(30)`
   - *Impact:* Operators setting `ONBOARDING_SESSION_TTL_HOURS=48` in `.env` will find their sessions expiring after 48 **minutes** instead of 48 **hours**, causing onboarding session dropoffs.
3. **Unvalidated Variables:** `OUTBOX_TRANSPORT`, `ERP_SITE_*`, and gateway credentials in `.env.example` are omitted from the Zod schema entirely.

---

## 5. Transaction Boundary Violations & Audit Atomicity

In `src/server/identity/audit.ts`, two audit logging mechanisms are provided:
```typescript
// 1. Standalone database insert
export async function writeAuditLog(params: AuditLogParams): Promise<void> {
  await db.auditLog.create({ data: auditData(params) });
}

// 2. Transactional insert bound to the caller's transaction client
export async function writeAuditLogTx(tx: Prisma.TransactionClient, params: AuditLogParams): Promise<void> {
  await tx.auditLog.create({ data: auditData(params) });
}
```

### The Flaw in Core Checkout Services

An inspection of `saleService.ts` demonstrates that `writeAuditLog` is invoked **outside and after** the interactive transaction:

```typescript
// apps/web/src/server/sales/saleService.ts:779-786
      return created;
    }); // <-- INTERACTIVE TRANSACTION COMMITS HERE (LINE 780)

    await writeAuditLog({ // <-- SEPARATE CONNECTION, NON-ATOMIC (LINE 782)
      tenantId: input.tenantId,
      userId: input.cashierUserId,
      action: "SaleCompleted",
      correlationId: input.correlationId,
      metadata: { ... },
    });
```

The exact same violation occurs in:
- `apps/web/src/server/sales/saleCancelService.ts`: line 161 (after `db.$transaction` commit)
- `apps/web/src/server/sales/exchangeService.ts`: line 190 (after `db.$transaction` commit)

### Failure Scenarios:
1. **Network Reset / Connection Drop:** The sale is committed, stock is deducted, and cash is recorded. However, the audit connection fails. The sale has occurred with zero audit trail.
2. **Process Termination / Restart:** Server restart or Lambda timeout immediately after line 780 creates an unlogged sale.
3. **Duplicate Exceptions:** If `writeAuditLog` throws a connection exception, the API route returns HTTP 500 to the POS terminal, causing the cashier to believe the checkout failed and retry, generating a **duplicate charge and duplicate stock reduction**.

> **Remediation:** Checkout, cancellation, and exchange services must pass `tx` into `writeAuditLogTx(tx, ...)` inside `db.$transaction` so that business mutations and audit records commit atomically.

---

## 6. Service Layer vs Route Handler Separation

A key architectural principle of multi-tenant enterprise software is isolating database queries within domain services, ensuring route handlers only manage HTTP parsing, tenant authentication, and status serialization.

### Direct Database Access in Route Handlers

**17 API route handlers** directly query `db.*` (Prisma), completely bypassing domain services:

```
apps/web/src/app/api/v1/auth/logout/route.ts
apps/web/src/app/api/v1/catalog/attributes/route.ts
apps/web/src/app/api/v1/catalog/products/check-name/route.ts
apps/web/src/app/api/v1/catalog/products/route.ts
apps/web/src/app/api/v1/catalog/size-groups/route.ts
apps/web/src/app/api/v1/catalog/top-selling/route.ts
apps/web/src/app/api/v1/commerce/flipkart/webhook/route.ts (12 raw db calls!)
apps/web/src/app/api/v1/inventory/export/route.ts
apps/web/src/app/api/v1/pos/devices/[id]/opening-cash/route.ts
apps/web/src/app/api/v1/pos/offline-catalog/route.ts
apps/web/src/app/api/v1/products/[id]/duplicate/route.ts
apps/web/src/app/api/v1/products/[id]/variants/route.ts
apps/web/src/app/api/v1/purchases/check-duplicate-bill/route.ts
apps/web/src/app/api/v1/purchasing/save-alias/route.ts
apps/web/src/app/api/v1/staff/active/route.ts
apps/web/src/app/api/v1/staff/attendance/punch/route.ts
apps/web/src/app/api/v1/staff/[userId]/route.ts
```

> **Security & Tenancy Impact:** Bypassing the service layer bypasses centralized tenant scoping filters, permission checks, and audit logging, significantly increasing the probability of IDOR vulnerabilities.

---

## 7. Circular Module Dependencies

Graph traversal across `apps/web/src` identified a direct mutual circular dependency:

```
CYCLE DETECTED:
apps/web/src/server/events/publisher.ts
  └── imports: apps/web/src/server/erp/outboxPublisher.ts
       └── imports: apps/web/src/server/events/publisher.ts
```

### Analysis:
1. `src/server/events/publisher.ts` defines the abstract interface `OutboxPublisher` and `PublishableEvent`.
2. At the bottom of `publisher.ts` (line 164), `resolveOutboxPublisher()` directly imports `ErpOutboxPublisher` from `src/server/erp/outboxPublisher.ts`.
3. `src/server/erp/outboxPublisher.ts` (line 15) imports `type { PublishableEvent, OutboxPublisher }` from `src/server/events/publisher.ts`.

```mermaid
flowchart LR
    PUB["server/events/publisher.ts\n(Core Messaging Abstraction)"]
    ERP["server/erp/outboxPublisher.ts\n(Specific ERPNext Adapter)"]
    
    PUB -->|imports ErpOutboxPublisher| ERP
    ERP -->|imports OutboxPublisher interface| PUB
```

### Architectural Defect:
The generic event publishing abstraction is tightly coupled to a specific ERP implementation (`ErpOutboxPublisher`), which transitively pulls in 12 domain adapters, database clients, and ERP error modules. This breaks the Inversion of Control principle.

---

## 8. Code Duplication & Reusability Matrix

| Capability | Locations with Redundant Logic | Impact / Risk | Remediation |
| :--- | :--- | :--- | :--- |
| **GST / Tax Arithmetic** | `saleTotals.ts`, `gstCalculation.ts`, `taxSettings.ts`, `AddProductWizard.tsx`, `ProductEditor.tsx` | Divergence between counter calculation and catalogue price setup | Extract single authoritative `taxMath.ts` into `@/shared/tax/` |
| **Barcode Scan Resolution** | `PosTerminal.tsx:730`, `useTill.ts:247`, `scanResult.ts:28`, `billScan.ts:212` | Inconsistent handling of inactive or uncounted SKUs across surfaces | Standardize all barcode scans on `classifyScan()` |
| **Minor Unit Formatting** | `saleTotals.ts:188` (`formatMinor`), ad-hoc inline divisions (`price / 100`) in 8 components | Inconsistent decimal rendering (`₹10.5` vs `₹10.50`) | Enforce single `formatPaise()` / `formatMinor()` formatter |
| **API Error Responses** | `src/lib/apiError.ts` vs manual `NextResponse.json({ error })` in 14 routes | Inconsistent error shape, missing `correlationId`, breaking client error catalog | Enforce `apiError()` envelope across all route handlers |

---

## 9. Repository Hygiene, Dead Code & Package Health

### 9.1 Root Directory Clutter (27 Orphaned Debug/Hack Scripts)

A large collection of transient debugging, migration, and AI-generation scripts have been committed to the repository root:

```
D:/amburax-projects/AMBURAX-PULSE/G-POS/
├── temp_pos.tsx            (35.2 KB - Abandoned POS prototype)
├── update_workspace.cjs    (23.2 KB - One-off refactoring script)
├── fix_pos.js              (9.5 KB)
├── update_demo_seed.mjs    (7.6 KB)
├── update_seed.mjs         (7.3 KB)
├── add_more_seed.mjs       (5.4 KB)
├── append_tests.js         (4.6 KB)
├── append_css.cjs          (4.1 KB)
├── fix_service.js          (3.3 KB)
├── fix_saleQueries.cjs     (2.5 KB)
├── fix_test.cjs            (1.4 KB)
├── appendCss.js            (1.3 KB)
├── append_tests.cjs        (1.2KB)
├── fix.js / fix2.js        (1.8 KB)
├── fix_methods.js          (946 B)
├── fix_state.js            (991 B)
├── fix_any.js              (296 B)
├── fix_route.js            (271 B)
├── fix_test_ids.js         (286 B)
├── fix_ts.js               (299 B)
├── check.cjs               (219 B)
├── rename.js               (575 B)
├── test-pg.js              (720 B)
├── setup-pg.sh / fix-pg.sh (1.2 KB)
└── apps/web/backup_before_1b.dump (0 Bytes - Empty file)
```

> **Recommendation:** Move approved database seed utilities to `scripts/db/` and permanently purge all 22 one-off `fix_*.js`, `append_*.js`, and `temp_pos.tsx` files.

### 9.2 Package Health & Dependency Audit

- **`xlsx: "^0.18.5"`:** Used only in `src/lib/importParser.ts` for catalog bulk import. Statically imported into client component `ImportClient.tsx`. This pulls a large binary parser into the browser bundle. Furthermore, `xlsx` versions below 0.19.3 have known prototype pollution vulnerabilities.
  - *Recommendation:* Dynamically import `xlsx` on-demand via `const XLSX = await import("xlsx")` or migrate spreadsheet parsing to a server action.
- **Node & NPM Engine Alignment:** Root `package.json` specifies `"node": ">=22"`, while Neon and Vercel environments frequently default to Node 20. Ensure runtime target parity.

---

## 10. Phase B & C Remediation Roadmap

To ensure AMBURAX G-POS reaches commercial-grade enterprise reliability, the following phased remediation actions are assigned:

```mermaid
flowchart TD
    subgraph PhaseB["Phase B: Contract & Architecture Freeze"]
        B1["Define AuditAction Enum (148 string actions -> unified taxonomy)"]
        B2["Agree on Single POS Surface Strategy (Consolidate /pos & /till)"]
        B3["Fix env.ts TTL Mismatch & add missing transport vars"]
    end

    subgraph PhaseC["Phase C: Implementation (Isolated Worktrees)"]
        C1["Agent 04: Switch checkout audit logging to writeAuditLogTx inside db.$transaction"]
        C2["Agent 02: Refactor PosTerminal.tsx monolith into domain subcomponents"]
        C3["Agent 04: Refactor 17 API routes to route through domain service layer"]
        C4["Agent 09: Decouple publisher.ts from ErpOutboxPublisher (break circular cycle)"]
        C5["Agent 10: Clean repository root clutter (purge 27 dead scripts)"]
    end

    PhaseB --> PhaseC
```

### High-Priority Action Matrix:

| Action Item | Target File(s) | Severity | Target Agent | Phase |
| :--- | :--- | :---: | :---: | :---: |
| **Make Audit Logging Atomic** | `saleService.ts`, `saleCancelService.ts`, `exchangeService.ts` | **CRITICAL** | AGENT 04 | Phase C |
| **Decompose POS Monolith** | `src/app/(app)/pos/PosTerminal.tsx` | **HIGH** | AGENT 02 | Phase C |
| **Reconcile Dual POS Routes** | Deprecate `/till` or merge into `/pos`; unify `amb-*` tokens | **HIGH** | AGENT 02 | Phase B/C |
| **Enforce Service Boundaries** | 17 routes in `src/app/api/v1/` | **HIGH** | AGENT 04 | Phase C |
| **Fix Environment TTL Mismatch**| `src/lib/env.ts`, `apps/web/.env.example` | **HIGH** | AGENT 09 / 10 | Phase B |
| **Strict Action Enum** | `src/server/identity/audit.ts` (`AuditAction` union) | **MEDIUM** | AGENT 03 / 09 | Phase B |
| **Break Circular Dependency** | `src/server/events/publisher.ts`, `src/server/erp/outboxPublisher.ts` | **MEDIUM** | AGENT 09 | Phase C |
| **Relocate Client Hooks** | Move `promotionsStore.ts` out of `src/server/` to `src/client/` | **MEDIUM** | AGENT 09 | Phase C |
| **Dynamic Import for XLSX** | `src/lib/importParser.ts` | **LOW** | AGENT 09 | Phase C |
| **Purge Root Hack Scripts** | Delete 27 loose `.js`/`.cjs`/`.tsx` files in repository root | **LOW** | AGENT 10 | Phase C |

---

## 11. Verification Sign-Off

This audit has been conducted under strict Phase A read-only rules. No application source code was modified during this evaluation. All findings are substantiated by source file citations, metric counts, and static analysis outputs.

- **Audited By:** AGENT 09 — CODE QUALITY ARCHITECT
- **Report Path:** `D:/amburax-projects/AMBURAX-PULSE/G-POS/qa-assessment/CODE-QUALITY-AND-ARCHITECTURE-REPORT.md`
- **Delivery Target:** Master Orchestrator (AGENT 00)
