# AMBURAX G-POS — PHASE C.4 `CONC-COMP-01` FIX PROPOSAL

| Field | Value |
| :--- | :--- |
| **Defect ID** | `CONC-COMP-01` (Severity: **HIGH**) |
| **Affected Module** | `apps/web/src/server/tenant/tenantCompany.ts` (`ensureTenantCompany`) |
| **Authority** | AGENT 00 — Master Engineering Orchestrator |
| **Status** | **PROPOSAL SUBMITTED — NOT YET IMPLEMENTED (AWAITING OWNER APPROVAL)** |
| **Triggering Failures** | `sales.test.ts` (4b, 4c) · `posSession.test.ts` (lines 692, 716) |
| **Introducing Commit** | `59c48fb9ca21e0412c4f11633eaaac414c5f585c` (`2026-11-13 21:14:58 +0530`, `fix(tenant): auto-authorize every new store and account with legal company for khata`) |

---

## 1. Root Cause Analysis

When a tenant has **no existing `Company` row** (or its `Store.companyId` is `NULL`) and two or more concurrent HTTP requests execute `createSale()` simultaneously (for example, a double-click idempotency race or two cashiers ringing up the very first bills for a newly provisioned tenant):

1. Both requests read `store` at `apps/web/src/server/sales/saleService.ts:270-273` and observe `storeScopeOf(store) === null`.
2. Both enter `if (!scope && store)` at `saleService.ts:278` and concurrently invoke `await ensureTenantCompany(input.tenantId, undefined, store.currency || "INR")` (line 279).
3. Inside `apps/web/src/server/tenant/tenantCompany.ts`:
   - **Lines 38–42:** Both execute `client.company.findFirst({ where: { tenantId }, orderBy: { createdAt: "asc" } })` and both observe `null`.
   - **Lines 56–57:** Both deterministically derive the identical `code = abbreviationFor(companyName).slice(0, 20)` (e.g., `"TAR"` for `"Tenant A Retail"`).
   - **Lines 59–67:** Both execute `client.company.findUnique({ where: { tenantId_code: { tenantId, code } } })` and both observe `null`.
   - **Lines 69–77:** Both execute `client.company.create({ data: { tenantId, name: companyName, code, currency } })`.
4. PostgreSQL enforces the composite unique constraint `@@unique([tenantId, code])` (`apps/web/prisma/schema.prisma:2172`).
   - Request A commits the `INSERT` and succeeds.
   - Request B immediately fails with **Prisma `P2002` / PostgreSQL `23505` (`Unique constraint failed on the fields: (tenantId, code)`)**, which is **uncaught** and propagates out of `createSale()` as an unhandled rejection (HTTP `500` in production).
5. **Cascade Failure Observed in Integration Suites:**
   - In `sales.test.ts:450` (`Promise.all([createSale(...), createSale(...)])`) and `posSession.test.ts:694` (`Promise.all([createSale, createSale, createSale])`), `Promise.all` rejects immediately when Request B throws `P2002`, **without awaiting Request A's still-running database transaction**.
   - Vitest immediately advances to the next test (`sales.test.ts:464` / `posSession.test.ts:716`) whose `beforeEach` invokes `resetDatabase()` (`DELETE FROM ...` across all public tables), which collides with Request A's still-active transaction and fails with PostgreSQL `40P01: deadlock detected`.

---

## 2. Exact Affected Code Locations & Callers

### Primary Defect Location
- `apps/web/src/server/tenant/tenantCompany.ts:26-89` (race window spans lines `38-78`; store auto-linking at lines `81-86`).
- Schema constraint: `apps/web/prisma/schema.prisma:2143-2176` (`model Company`, `@@unique([tenantId, code])` at line `2172`).

### Complete Caller Inventory (5 Production Call Sites)
| Call Site | Line | Passes Interactive `tx`? | Risk Under Concurrency |
| :--- | :---: | :---: | :--- |
| `apps/web/src/server/sales/saleService.ts` | 279 | No (`undefined`, uses `db`) | **CRITICAL:** Triggered on concurrent double-click or multi-till first checkout. |
| `apps/web/src/server/tenant/storeSetup.ts` | 116 | **YES (`tx`)** | **CRITICAL:** Inside interactive `db.$transaction`. A naive `try/catch P2002` would abort the outer PostgreSQL transaction (`25P02`)! |
| `apps/web/src/server/tenant/addStore.ts` | 61 | No (`undefined`) | Concurrent add-store requests race on `company.create`. |
| `apps/web/src/app/(app)/khata/page.tsx` | 147 | No (`undefined`) | Parallel browser page loads on `/khata` race on first visit. |
| `apps/web/src/server/imports/importService.ts` | 135 | No (`undefined`) | Parallel CSV/Excel imports race on first import. |

---

## 3. Transaction & Unique-Constraint Analysis

### Why Naive Fixes Fail in PostgreSQL
1. **Naive `try { client.company.create(...) } catch (P2002) { findFirst(...) }` is UNSAFE when `tx` is provided (`storeSetup.ts:116`):**
   - In PostgreSQL, any constraint error (`23505`) inside an explicit `BEGIN ... COMMIT` transaction puts the transaction into an **aborted state (`SQLSTATE 25P02: current transaction is aborted, commands ignored until end of transaction block`)**.
   - Subsequent `client.company.findFirst(...)` inside the `catch` block will immediately fail with `25P02` unless wrapped in a `SAVEPOINT`, which Prisma interactive transactions do not expose cleanly.
2. **Naive `client.company.upsert({ where: { tenantId_code }, create: {...}, update: {} })` can still race or perform unnecessary writes:**
   - In Prisma 5, `upsert` with an empty `update: {}` does not guarantee single-statement `ON CONFLICT DO NOTHING` semantics across all adapters and still requires a fallback if another transaction inserted a company with a different `code` for the same `tenantId`.
3. **Correct PostgreSQL Primitive — Atomic `INSERT ... ON CONFLICT ("tenantId", "code") DO NOTHING`:**
   - Executes as a **single atomic SQL statement** inside PostgreSQL.
   - If a concurrent transaction wins the unique index slot on `("tenantId", "code")`, PostgreSQL silently inserts `0` rows **without throwing `23505` and without aborting any enclosing interactive transaction (`tx`)**!
   - Followed immediately by `client.company.findFirst({ where: { tenantId }, orderBy: { createdAt: "asc" } })`, both the winner and all concurrent losers deterministically resolve the **exact same authoritative `Company` row**.
   - **Edge Case (Read-Committed Visibility During Concurrent Uncommitted Insert):** Under PostgreSQL `READ COMMITTED`, if Transaction A inserts `("tenantA", "TAR")` and has not yet committed when Transaction B executes `INSERT ... ON CONFLICT DO NOTHING`, PostgreSQL **blocks Transaction B on the unique index tuple until Transaction A commits or rolls back**:
     - If A commits -> B unblocks, observes the conflict, does `DO NOTHING`, and B's subsequent `SELECT` immediately sees A's committed row!
     - If A rolls back -> B unblocks, inserts the row itself, and B's subsequent `SELECT` sees its own row!
     - Thus **zero `P2002` errors, zero `25P02` transaction aborts, and zero empty `findFirst` races** under `READ COMMITTED`.
   - *(Note on `SERIALIZABLE` isolation: if any future caller invokes `ensureTenantCompany` inside a `SERIALIZABLE` tx, PostgreSQL may raise `40001`, which is standard retryable serialization failure; none of the 5 current callers run `ensureTenantCompany` inside `SERIALIZABLE`.)*

---

## 4. Proposed Minimal Patch (For Owner Review — NOT Applied Yet)

```diff
--- a/apps/web/src/server/tenant/tenantCompany.ts
+++ b/apps/web/src/server/tenant/tenantCompany.ts
@@ -1,3 +1,4 @@
+import { randomUUID } from "node:crypto";
 import { Prisma } from "@prisma/client";
 import { db } from "@/server/db";
 
@@ -56,25 +57,38 @@ export async function ensureTenantCompany(
     }
 
     const baseCode = abbreviationFor(companyName).slice(0, 20);
-    let code = baseCode;
+    const code = baseCode;
+    const normalizedCurrency = preferredCurrency.toUpperCase();
 
-    if (client.company.findUnique) {
-      const existingCode = await client.company.findUnique({
-        where: { tenantId_code: { tenantId, code } },
-        select: { id: true },
+    if (typeof client.$executeRaw === "function") {
+      // Atomic conflict-safe insert: blocks on unique index until concurrent winner commits/rolls back,
+      // never raises 23505/P2002, and never aborts an enclosing interactive transaction (25P02).
+      await client.$executeRaw`
+        INSERT INTO "companies" ("id", "tenantId", "name", "code", "currency", "createdAt", "updatedAt")
+        VALUES (${randomUUID()}, ${tenantId}, ${companyName}, ${code}, ${normalizedCurrency}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
+        ON CONFLICT ("tenantId", "code") DO NOTHING
+      `;
+
+      company = await client.company.findFirst({
+        where: { tenantId },
+        orderBy: { createdAt: "asc" },
+        select: { id: true, name: true, code: true, currency: true },
       });
-      if (existingCode) {
-        code = `${baseCode.slice(0, 16)}_${Date.now().toString(36).slice(-3)}`.toUpperCase();
-      }
+    } else {
+      // Fallback strictly for offline unit-test mocks that stub `company.create` without `$executeRaw`.
+      company = await client.company.create({
+        data: {
+          tenantId,
+          name: companyName,
+          code,
+          currency: normalizedCurrency,
+        },
+        select: { id: true, name: true, code: true, currency: true },
+      });
     }
 
-    company = await client.company.create({
-      data: {
-        tenantId,
-        name: companyName,
-        code,
-        currency: preferredCurrency.toUpperCase(),
-      },
-      select: { id: true, name: true, code: true, currency: true },
-    });
+    if (!company) {
+      throw new Error(`ensureTenantCompany: failed to resolve company for tenant ${tenantId}`);
+    }
   }
 
   // 2. Auto-link any unlinked stores belonging to this tenant to this company
```

### Additional Minimal Hardening (Lock & Write Minimization on Line 81)
Notice lines 81–86 currently execute `UPDATE "stores" SET "companyId" = $1 WHERE "tenantId" = $2 AND "companyId" IS NULL` on **every** call to `ensureTenantCompany`, even when all stores are already linked (though `saleService.ts:278` only calls it when `!scope`). Retaining `WHERE "tenantId" = $2 AND "companyId" IS NULL` ensures:
- Zero row locks are taken on stores that already have a `companyId` (no lock interference with concurrent checkouts on already-mapped stores).
- Idempotent across concurrent callers: if two callers simultaneously link the same unlinked store, both assign the exact same `company.id`.

---

## 5. Deadlock & Idempotency Analysis (Canonical 6-Level Lock Hierarchy)

1. **Relationship to Canonical 6-Level Lock Hierarchy (`Customer -> Store -> StockLevel -> Reservation -> PendingPriceChange -> Idempotency`):**
   - In `saleService.ts:279`, `ensureTenantCompany(input.tenantId, undefined, ...)` executes **outside and strictly before** `createSale()`'s interactive transaction begins (`saleService.ts:570+`).
   - Therefore, its `companies` upsert and `stores` `WHERE companyId IS NULL` auto-commit **before** `createSale()` acquires any Level 1–6 locks. **Zero circular wait with `createSale()` is possible.**
   - In `storeSetup.ts:116`, `ensureTenantCompany(session.tenantId, tx, ...)` runs during onboarding before any POS sale/inventory transaction exists for that store. Lock order inside `storeSetup` is `companies -> stores` (strictly before any `stock_levels`), creating **zero cycle** with checkout's `Customer -> Store -> StockLevel`.
2. **Idempotency Invariant Preserved:**
   - Under `N` concurrent `createSale()` calls with the **same `idempotencyKey`** (e.g., `sales.test.ts` 4b & `posSession.test.ts:692`), all `N` calls resolve the exact same `Company` row without throwing `P2002`, then enter `createSale()`'s existing `Sale` unique-idempotency-key race handler where exactly 1 sale commits and `N - 1` calls return `{ status: "ok", duplicate: true, sale }`.
   - Under `N` concurrent `createSale()` calls with **distinct `idempotencyKey`s** on a brand-new tenant, exactly 1 `Company` row is created, all `N` sales commit cleanly with identical `companyId`, and `stores.companyId` is linked once.
3. **Important Policy Cross-Check (`INT-POLICY-01`):**
   - Before applying this patch, the Project Owner should also confirm Policy A from `PHASE-C.4-INTEGRATION-FAILURE-ANALYSIS.md`: whether `saleService.ts:278-292` (commit `59c48fb9`) is indeed intended to auto-link `companyId: null` stores at checkout time (in which case `customerUdhar.test.ts` lines 131 & 274 are updated to match), OR whether `saleService.ts:278-292` should be removed so unmapped stores remain unmapped. Note that **`ensureTenantCompany()` itself STILL requires the atomic `ON CONFLICT DO NOTHING` fix regardless**, because `khata/page.tsx`, `addStore.ts`, `storeSetup.ts`, and `importService.ts` all call it concurrently too!

---

## 6. PostgreSQL Concurrency Regression Test Design

Once Owner approves implementation, add `apps/web/src/test-integration/ensureTenantCompanyConcurrency.test.ts` targeting real PostgreSQL 16 (`amburax_test`):

1. **Test 1 — 10-Way Concurrent `ensureTenantCompany` on Blank Tenant:**
   - Seed `tenantA` with zero `Company` rows and `Store A` (`companyId: null`).
   - Fire `Promise.all(Array.from({ length: 10 }, () => ensureTenantCompany(IDS.tenantA, undefined, "INR")))`.
   - Assert: zero rejections; all 10 resolved objects have the exact same `id` and `code`; `db.company.count({ where: { tenantId: IDS.tenantA } }) === 1`; `Store A.companyId === company.id`.
2. **Test 2 — Inside-Transaction (`tx`) Conflict Safety (No `25P02` Abort):**
   - Fire two concurrent `db.$transaction(async (tx) => { const co = await ensureTenantCompany(IDS.tenantA, tx, "INR"); const count = await tx.company.count({ where: { tenantId: IDS.tenantA } }); return { co, count }; })`.
   - Assert: neither transaction aborts with `25P02` or throws `P2002`; both return `count === 1` and identical `co.id`.
3. **Test 3 — Concurrent First-Ever `createSale()` With Identical Idempotency Key (`sales.test.ts` 4b & `posSession.test.ts:692`):**
   - Fire 5 concurrent `createSale()` calls with the same `idempotencyKey` on a tenant with zero `Company` rows.
   - Assert: all 5 return `status: "ok"` with identical `sale.id`; `db.company.count === 1`; `db.sale.count === 1`; `db.outboxEvent.count(SaleCompleted) === 1`; `stock_levels.quantity` decremented once.
4. **Test 4 — Concurrent First-Ever `createSale()` With Distinct Idempotency Keys:**
   - Fire 5 concurrent `createSale()` calls with distinct `idempotencyKey`s on a tenant with zero `Company` rows.
   - Assert: all 5 succeed; `db.company.count === 1`; `db.sale.count === 5`; all 5 sales carry the same `companyId`; stock decremented by exact sum of 5 bills; bill numbers strictly unique (`Store.nextBillSeq` incremented by 5).
5. **Test 5 — Existing Suites Re-Verified Green:**
   - Re-run `apps/web/src/test-integration/sales.test.ts` (expected **44/44 PASS**) and `apps/web/src/test-integration/posSession.test.ts` (expected **43/43 PASS**).
