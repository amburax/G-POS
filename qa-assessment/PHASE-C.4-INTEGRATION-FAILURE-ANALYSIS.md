# AMBURAX G-POS — PHASE C.4 INTEGRATION FAILURE ANALYSIS

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS |
| **Authority** | AGENT 00 — Master Engineering Orchestrator |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` (`b03c2e84030aec7f5311b40b5433a6937eea84fe`) |
| **Scope** | All 10 Failing Integration Assertions Across 6 Files (Out of 70 Files / 908 Tests) |
| **Date** | 2026-11-18T11:15:00+05:30 |

---

## 1. Executive Classification Matrix (All 10 Integration Failures)

Every failure below is traced to exact file paths, line numbers, and introducing Git commits — **zero claims are made without commit/code evidence**.

| # | Test File & Line | Failing Test / Assertion | Classification | Introducing Commit & Date | Proposed Resolution |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **1** | `sales.test.ts:450` | `(4b) concurrent identical submissions still produce exactly one sale` (`ensureTenantCompany` P2002) | **Actual Application Defect** (`CONC-COMP-01`) | `59c48fb9` (`2026-11-13`) | Apply atomic `ON CONFLICT DO NOTHING` patch (`PHASE-C.4-CONC-COMP-01-FIX-PROPOSAL.md`). |
| **2** | `sales.test.ts:464` | `(4c) the same idempotency key in a different tenant...` (`40P01` deadlock in `resetDatabase`) | **Cascade of Actual Application Defect** (`CONC-COMP-01`) | `59c48fb9` (`2026-11-13`) | Automatically resolved once #1 stops rejecting `Promise.all` with an in-flight sibling tx. |
| **3** | `posSession.test.ts:694` | `creates one sale when the same key is submitted concurrently in a shift` (`ensureTenantCompany` P2002) | **Actual Application Defect** (`CONC-COMP-01`) | `59c48fb9` (`2026-11-13`) | Same `CONC-COMP-01` patch in `tenantCompany.ts`. |
| **4** | `posSession.test.ts:716` | `returns the original sale when a key is replayed with a different payload` (`40P01` deadlock in `resetDatabase`) | **Cascade of Actual Application Defect** (`CONC-COMP-01`) | `59c48fb9` (`2026-11-13`) | Automatically resolved once #3 is fixed. |
| **5** | `customerUdhar.test.ts:131` | `fails closed on onAccountMinor > 0...` (`expect(res.reason).toContain("isn't linked to a company")`) | **Product Policy Contradiction / Stale Test Expectation** | `59c48fb9` (`2026-11-13`) | **Owner Decision Required (`INT-POLICY-01`)** — see §2.1. |
| **6** | `customerUdhar.test.ts:153` | `general customer search preserves privacy and does not expose due balances` (`dueMinor: 0` present) | **Privacy Policy Conflict / Stale Test Expectation** (`SEC-PRIV-01`) | `9ee5de25` (`2026-11-14`) & `7344abf1` (`2026-11-14`) | **Owner Decision Required (`SEC-PRIV-01`)** — see §2.2. |
| **7** | `customerUdhar.test.ts:274` | `a new sale at an unmapped Store carries no scope rather than an invented one` (`companyId: co-...1, INR`) | **Product Policy Contradiction / Stale Test Expectation** | `59c48fb9` (`2026-11-13`) | **Owner Decision Required (`INT-POLICY-01`)** — see §2.3. |
| **8** | `erpCatalog.test.ts:61` | `does not contact ERPNext for an unresolved zero-rate variant` (resolved `undefined` instead of rejecting) | **Invalid Fixture / Stale Test Expectation** | `098aa123` (`2026-10-30`) | Update test fixture to GST-registered tenant (`taxId` set) so `catalogAdapter.ts:110` triggers `validation_failed`. |
| **9** | `erpKhata.test.ts:125` | `queries customer receivables from ERPNext...` (`overdueMinor` expected `5000`, received `20000`) | **Clock / Date Issue** | Hardcoded `due_date: "2026-10-25"` at `erpKhata.test.ts:107` | Make test fixture dates relative to `new Date()` (e.g., `-30d` overdue, `+15d` future unpaid). |
| **10** | `gstSetup.test.ts:48` | `turning GST on makes 'no GST' products need a type...` (Gujarat GSTIN `24...` refused for `MH` store) | **Invalid Fixture / Stale Test Expectation** | `a1653e6f` (`2026-10-25`) | Update `VALID_GSTIN` in `gstSetup.test.ts` to a valid Maharashtra (`27...`) GSTIN matching `Store A` (`state: "MH"`), and add explicit negative test for cross-state GSTIN. |

---

## 2. Detailed Forensic Analysis by File

### 2.1–2.3 `apps/web/src/test-integration/customerUdhar.test.ts` (3 Failures)

#### Failure A (Line 131) & Failure C (Line 274) — Unmapped Store Scope Contradiction (`INT-POLICY-01`)
- **Test Code (`customerUdhar.test.ts:123-134`):**
  - Calls `billTotal()`, which rings a cash sale on `Store A` (seeded with `companyId: null`).
  - Then calls `bill({ customerId: COMMERCE_IDS.customerA, onAccountMinor: total })` and asserts `res.reason` contains `"isn't linked to a company"` (line 131).
- **Test Code (`customerUdhar.test.ts:269-275`):**
  - Explicitly sets `Store A` to `companyId: null` (line 270), rings a cash sale, and asserts `{ companyId: null, currencySnapshot: null }` (line 274).
  - Actual DB row returned `{ companyId: "co-aaaaaaaaaaaaaaaaaaaaaa1", currencySnapshot: "INR" }`.
- **Supporting Git & Code Evidence:**
  - Commit `59c48fb9ca21e0412c4f11633eaaac414c5f585c` (`2026-11-13`, `fix(tenant): auto-authorize every new store and account with legal company for khata`) inserted lines 277–292 into `apps/web/src/server/sales/saleService.ts`:
    ```ts
    // Line 275-276 (OLD comment left untouched):
    // Legal company and currency come only from the persisted Store, never the request. An
    // unmapped Store still sells as before; its sales simply carry no scope.
    let scope = storeScopeOf(store);
    if (!scope && store) {
      await ensureTenantCompany(input.tenantId, undefined, (store as any).currency || "INR");
      const refreshed = ...
      if (refreshed) scope = storeScopeOf(refreshed);
    }
    ```
  - **Architectural Contradiction Uncovered:** Lines 277–292 directly contradict the preceding comment at lines 275–276 and render line 510–515 (`if (!scope) return { status: "credit_facility_unavailable", reason: "This store isn't linked to a company..." }`) unreachable for `companyId: null` stores (reachable only when a store has a `companyId` whose currency mismatches `store.currency`, which is why line 277–283 of `customerUdhar.test.ts` still passed!).
- **Classification:** **Product Policy Contradiction / Stale Test Expectation** (requires Owner confirmation: if commit `59c48fb9`'s auto-linking is the intended business rule, remove the obsolete comment at `saleService.ts:275-276` and update `customerUdhar.test.ts:131,269-275` to verify auto-company attachment; if unmapped stores must NOT be auto-linked during checkout, remove `saleService.ts:278-292`).

#### Failure B (Line 153) — `dueMinor` Exposure in General Customer Search (`SEC-PRIV-01`)
- **Test Code (`customerUdhar.test.ts:150-157`):**
  ```ts
  it("general customer search preserves privacy and does not expose due balances", async () => {
    const [hit] = await searchCustomers({ tenantId: T, query: "9000000001" });
    expect(hit).toBeDefined();
    expect(hit).not.toHaveProperty("dueMinor"); // FAILED: Received 0
  });
  ```
- **Supporting Git & Code Evidence:**
  - Commit `9ee5de25e1aea1b9b159dd07e1063344ae1aecb9` (`2026-11-14 08:07:17 +0530`, `fix(khata): wire customer dues to pos, directory, profile, and fix opening due creation on import`) added `dueMinor?: number` to `CustomerHit` and populated `dueMinor` inside `searchCustomers()` (`apps/web/src/server/sales/customers.ts:137-145`).
  - Commit `7344abf12c6b33e7b48d3864a7067b4ba9c7fc47` (`2026-11-14 08:20:09 +0530`) batched that query into `getCustomersDueBatch()` to eliminate N+1 latency.
  - Neither commit updated `customerUdhar.test.ts:153`.
- **Classification:** **Privacy Policy Conflict / Stale Test Expectation** (`SEC-PRIV-01`). Requires Owner decision on whether cashiers should see `dueMinor` inside autocomplete search results (update test) or only after explicit customer selection (remove `dueMinor` from `searchCustomers()`).

---

### 2.4 `apps/web/src/test-integration/erpCatalog.test.ts` (1 Failure — Line 61)
- **Failing Assertion:** `expect(new ErpCatalogAdapter(transport).syncVariant(tenantId, created.variantId, "unresolved-tax")).rejects.toMatchObject({ kind: "validation_failed" })` -> resolved `undefined`.
- **Supporting Git & Code Evidence:**
  - Commit `098aa123f6d196ef8dfbf6dacbce90f8d7f41ede` (`2026-10-30 10:15:36 +0530`, `fix(catalog): allow sync of UNSPECIFIED tax treatment for non-GST tenants`) explicitly changed `apps/web/src/server/erp/catalogAdapter.ts:94-120`:
    ```ts
    const isGstShop = Boolean(tenant?.taxId?.trim());
    ...
    // UNSPECIFIED is refused for GST-registered shops and tenants that have ever registered for GST.
    if (variant.taxTreatment === GstTaxTreatment.UNSPECIFIED && (isGstShop || everTurnedOnGst)) {
      ...
      throw new ErpError({ kind: "validation_failed", ... });
    }
    ```
  - That commit added 300 lines of unit tests in `apps/web/src/test/catalogTaxSync.test.ts`, verifying non-GST shops MAY sync `UNSPECIFIED` while GST shops MUST reject it.
  - However, `erpCatalog.test.ts` Test 1 (lines 34–66) uses `seedTwoTenants()` where `tenantA.taxId` is `null` (non-GST shop), whereas Test 2 (line 78) explicitly sets `taxId: "27AAPFU0939F1ZV"`!
- **Classification:** **Invalid Fixture / Stale Test Expectation** (100% caused by commit `098aa123` changing non-GST policy without setting `taxId` in `erpCatalog.test.ts` Test 1).
- **Proposed Fix:** Set `taxId: "27AAPFU0939F1ZV"` on `tenantA` inside Test 1 of `erpCatalog.test.ts` (testing the GST-registered refusal path) and add a companion integration case confirming non-GST shops sync `UNSPECIFIED` cleanly.

---

### 2.5 `apps/web/src/test-integration/erpKhata.test.ts` (1 Failure — Line 125)
- **Failing Assertion:** `expect(receivables.overdueMinor).toBe(5000)` -> received `20000`.
- **Supporting Code Evidence:**
  - `apps/web/src/test-integration/erpKhata.test.ts:92-109` mocks two ERPNext invoices:
    - `SINV-001`: `outstanding_amount: 50.0`, `due_date: "2026-09-15"`, `status: "Overdue"` (`5000` minor)
    - `SINV-002`: `outstanding_amount: 150.0`, `due_date: "2026-10-25"`, `status: "Unpaid"` (`15000` minor)
  - `apps/web/src/server/khata/khataService.ts:240, 253-255` computes overdue status truthfully against the current India date:
    ```ts
    const today = erpDate(new Date()); // "2026-11-18"
    ...
    const isOverdue = inv.status === "Overdue" || (inv.due_date && inv.due_date < today);
    if (isOverdue) {
      overdueMinor += outMinor;
    }
    ```
  - Because today is `2026-11-18`, `"2026-10-25" < "2026-11-18"` evaluates to `true`, so `khataService.ts` **correctly** classifies `SINV-002` as overdue (`5000 + 15000 = 20000`).
- **Classification:** **Clock / Date Issue** (hardcoded calendar date `"2026-10-25"` expired on `2026-10-26`).
- **Proposed Fix:** Replace hardcoded `posting_date` / `due_date` strings in `erpKhata.test.ts:97-107` with dates computed relative to `Date.now()` (`-45 days`/`-30 days` for `SINV-001`, `-5 days`/`+15 days` for `SINV-002`).

---

### 2.6 `apps/web/src/test-integration/gstSetup.test.ts` (1 Failure — Line 48)
- **Failing Assertion:** `expect(on).toEqual({ status: "ok", needsReview: 1 })` -> received:
  ```json
  {
    "status": "invalid",
    "reason": "Your GSTIN is registered in Gujarat, but Store A (MH) is in another state. Every store in a GST-registered business must be in Gujarat; a store in another state needs its own GST registration and a separate business."
  }
  ```
- **Supporting Git & Code Evidence:**
  - Commit `a1653e6f97ced54cfa3bcb23972cb6e0c73b6118` (`2026-10-25 17:15:20 +0530`, `feat(gst): refuse the composition scheme, and GST for out-of-state stores`) added `storesOutsideGstin(gstin, stores)` validation inside `turnOnGst()` (`apps/web/src/server/catalog/gstSetup.ts`).
  - `seedTwoTenants()` (`apps/web/src/test-integration/db.ts`) creates `Store A` with `state: "MH"` (Maharashtra, GST state code `27`).
  - `gstSetup.test.ts:10` hardcodes `const VALID_GSTIN = "24ABCDE1234F1Z6"` (state code `24` = Gujarat), which was written on `2026-10-16` **before** commit `a1653e6f` introduced same-state store validation on `2026-10-25`.
- **Classification:** **Invalid Fixture / Stale Test Expectation** (application rule is working exactly as designed under Indian GST law — one GSTIN per state).
- **Proposed Fix:** Update `gstSetup.test.ts` to use a valid Maharashtra GSTIN (state code `27`, valid checksum, e.g., `"27AAPFU0939F1ZV"` already used in `costPinSupplierReturn.test.ts:38`) for the happy-path test against `Store A (MH)`, and retain a dedicated negative assertion verifying Gujarat GSTIN `24ABCDE1234F1Z6` is refused for `Store A (MH)`.
