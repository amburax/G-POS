# AMBURAX G-POS — PHASE C.4 PLAYWRIGHT E2E FAILURE ANALYSIS

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS |
| **Authority** | AGENT 00 — Master Engineering Orchestrator |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` (`b03c2e84030aec7f5311b40b5433a6937eea84fe`) |
| **Evidence Source** | `e2e-results.json`, Playwright `error-context.md` DOM snapshots, `task-5719.log` Next.js server log |
| **Scope** | Complete Triage of All **33 Failing E2E Tests** (Out of 23 Specs / 81 Tests; 45 Passed, 3 Skipped, 0 HTTP 500/503s) |
| **Date** | 2026-11-18T11:15:00+05:30 |

---

## 1. Two Mandatory Owner Questions Answered With Code & Git Evidence

### Question 1: Is `/dashboard` the intended current route, or is there a product routing regression from `/home`?
- **Verdict:** **`/dashboard` IS THE INTENDED CURRENT ROUTE. There is ZERO product routing regression.**
- **Supporting Code & Git Evidence:**
  1. Directory `apps/web/src/app/(app)/home` **does not exist** anywhere in the repository.
  2. The authoritative post-login landing page is `apps/web/src/app/(app)/dashboard/page.tsx` (implemented in commit `7ba0898` and refined across commits `9cc81a9`, `289919c`, `6f449c1`, `5dbfe9c`).
  3. Every server-side authentication redirect, onboarding completion flow, and navigation item routes to `/dashboard`:
     - `apps/web/src/app/auth/login/page.tsx:42` -> `redirect("/dashboard")`
     - `apps/web/src/app/auth/verify/page.tsx:17` -> `redirect("/dashboard")`
     - `apps/web/src/app/onboarding/complete/OnboardingCompleteView.tsx:68` -> `router.push("/dashboard")`
     - `apps/web/src/app/(app)/_components/navigation.ts:37` -> `{ label: "Dashboard", href: "/dashboard", status: "built" }`
     - `apps/web/src/app/(app)/pos/page.tsx:44` & `till/page.tsx:59` -> `redirect("/dashboard")` (even comments note `/home` was the legacy name).
  4. All E2E specs asserting `/home` (`catalog.spec.ts:10`, `dashboard.spec.ts:10`, `customers.spec.ts:11`, `inventory-adjustments.spec.ts:9,24,...`, `inventory-receipts.spec.ts:9,21,...`, `inventory.spec.ts:12`) are **stale test expectations**.

### Question 2: Is the login viewport discrepancy (`42.671875px` vs `44px`) a real UI defect or an outdated assertion?
- **Verdict:** **ACTUAL APPLICATION UI / CSS DEFECT (`UI-ZOOM-01`). The `44px` assertion in `login.spec.ts:374` is VALID and caught a real CSS regression.**
- **Supporting Mathematical, Code & Git Evidence:**
  1. `apps/web/src/app/auth/login/LoginForm.tsx:255-266` explicitly sizes the password reveal button to **`44px × 44px`** (`h-11 w-11` = `2.75rem × 2.75rem`) with a design comment documenting WCAG/touch target compliance (*"A 44px square hit area around an 18px glyph"*).
  2. Commit `f26e57f5e0be5c6f292accd12dedbb3f38b01f37` (`2026-11-14 09:44:54 +0530`, `fix(tablet): adjust zoom to 97%, enlarge product cards for tablet touch, and fix unit test mocks`) modified **`apps/web/src/app/globals.css:5-9`**:
     ```css
     html {
       zoom: 0.97;
       -moz-transform: scale(0.97);
       -moz-transform-origin: 0 0;
     }
     ```
  3. Applying `zoom: 0.97` to `html` scales every `44px` interactive control in the entire application down by 3%:
     $$44\text{ px} \times 0.97 = 42.68\text{ px} \quad (\text{Chromium subpixel box: } \mathbf{42.671875\text{ px}})$$
  4. **Blast Radius — This SINGLE CSS line causes 9 of the 33 E2E failures:**
     - **6 failures in `login.spec.ts:287` (`login.spec.ts:374`):** Password reveal button measured `42.671875px` across all 6 viewports (`1920x1080`, `1440x900`, `1280x720`, `1366x680`, `390x844`, `375x812`).
     - **1 failure in `ux.spec.ts:33` (`ux.spec.ts:51`):** Till payment buttons (`Cash`, `UPI`, `Card`) measured `43px` (`Math.round(42.68)`) instead of `>= 44px`.
     - **2 failures in `payment-click-repro.spec.ts:39` (`1920x1080` & `1280x720`, line 76):** `getBoundingClientRect().height` is multiplied by `0.97` while `scrollHeight` stays unscaled CSS pixels, falsely triggering `"no panel may be collapsed below its content"` (`box 755px vs content 776px`, `216px vs 221px`, `394px vs 404px` — all ~`0.97x`!).
  5. **Recommended Fix (Awaiting Owner Approval):** Remove global `zoom: 0.97` / `-moz-transform: scale(0.97)` from `apps/web/src/app/globals.css:5-9` and handle tablet density using responsive Tailwind spacing/grid tokens on `/pos` rather than global CSS zoom. **Never weaken the 44px assertion.**

---

## 2. Complete Root-Cause Breakdown of All 33 E2E Failures

### Cluster Summary Table
| Cluster ID | Root Cause | Failure Count | Classification | Affected Specs |
| :---: | :--- | :---: | :--- | :--- |
| **`UI-ZOOM-01`** | Global `html { zoom: 0.97 }` in `globals.css:6` (commit `f26e57f5`) | **9** | **Actual Application UI/CSS Defect** | `login.spec.ts` (6), `ux.spec.ts` (1), `payment-click-repro.spec.ts` (2) |
| **`UI-FORM-01`** | `LoginForm.tsx:214,237` omits `name="email"` & `name="password"` attrs (causing 60s `page.fill` timeout) + legacy `/home` URL | **11** | **Minor HTML Attr Defect + Stale Test Expectation** | `customers.spec.ts` (3), `inventory-adjustments.spec.ts` (4), `inventory-receipts.spec.ts` (3), `inventory.spec.ts` (1) |
| **`E2E-ROUTE-01`** | Legacy `/home` URL assertion (app routes to `/dashboard`) | **2** | **Stale Test Expectation** | `catalog.spec.ts` (1), `dashboard.spec.ts` (1) |
| **`E2E-HELPER-01`** | `e2e/terminal.ts:88-89` clicks terminal picker that detaches when `/till` auto-resumes an active shift | **5** | **Stale Test Helper Race** | `till-interaction.spec.ts` (3), `payment-click-repro.spec.ts` (2) |
| **`E2E-DETAILS-01`** | `SessionPanel.tsx:290-306` moved `Close shift` inside collapsed `<details>` (`Quick close without counting`) | **2** | **Stale Test Expectation** | `till-interaction.spec.ts` (1), `till-journey.spec.ts` (1) |
| **`E2E-COPY-01`** | UI copy updates: F6 modal `"Offers & Counter Schemes"` (removed `"Active "`); Breadcrumb `"Dashboard / Products"` (was `"Catalog"`) | **3** | **Stale Test Expectation** | `create-new-shop.spec.ts` (1), `full-shop-operations.spec.ts` (1), `catalog-redesign.spec.ts` (1) |
| **`E2E-FIXTURE-01`** | `customerProfile.spec.ts:35` calls `db.tenant.create()` without required `id` (`Null constraint violation on id`) | **1** | **Invalid Test Fixture** | `customerProfile.spec.ts` (1) |
| **TOTAL** | | **33** | **9 Actual UI Defects · 11 Hybrid (Missing `name` + `/home`) · 12 Stale Tests · 1 Invalid Fixture** | **15 Spec Files** |

---

## 3. Itemized 33-Failure Evidence Ledger

| # | Spec & Line | Test Title | Exact Failure Location & Message | Cluster / Classification |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `catalog-redesign.spec.ts:27` | browse, filter, inspect, edit and extend a product... | `e2e/catalog-redesign.spec.ts:35` — Breadcrumb expected `"Catalog"`, got `"Dashboard / Products"` (`products/page.tsx:90`) | `E2E-COPY-01` — **Stale test expectation** |
| 2 | `catalog.spec.ts:5` | Owner can create a product, edit it, and create a variant | `e2e/catalog.spec.ts:10` — `toHaveURL(/.*\/home/)` got `/dashboard` | `E2E-ROUTE-01` — **Stale test expectation** |
| 3 | `create-new-shop.spec.ts:4` | creates a new store, registers owner, sets up shop... | `e2e/create-new-shop.spec.ts:106` — `getByText(/Active Offers & Counter Schemes/i)` not found (actual heading: `"Offers & Counter Schemes"`, verified passing in `promotions-flow.spec.ts:38`) | `E2E-COPY-01` — **Stale test expectation** |
| 4 | `customerProfile.spec.ts:6` | loads customer profile with real data and blocks cross-tenant access | `e2e/customerProfile.spec.ts:35` — `prisma.tenant.create()` `Null constraint violation on (id)` (`Tenant.id` has no DB default) | `E2E-FIXTURE-01` — **Invalid fixture** |
| 5 | `customers.spec.ts:14` | loads the customer due & khata page... | `e2e/customers.spec.ts:8` — 60s timeout on `page.fill('input[name="email"]')` (`LoginForm.tsx:214` has `id="email"`, no `name` attr; line 11 also waits for `/home`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 6 | `customers.spec.ts:22` | can search customers | `e2e/customers.spec.ts:8` — Same (`input[name="email"]` + `/home`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 7 | `customers.spec.ts:29` | can open customer detail panel | `e2e/customers.spec.ts:8` — Same (`input[name="email"]` + `/home`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 8 | `dashboard.spec.ts:5` | User can log in, view KPIs, and log out | `e2e/dashboard.spec.ts:10` — `toHaveURL(/.*\/home/)` got `/dashboard` | `E2E-ROUTE-01` — **Stale test expectation** |
| 9 | `full-shop-operations.spec.ts:5` | comprehensive verification across all core & advanced shop workflows | `e2e/full-shop-operations.spec.ts:78` — `getByText(/Active Offers & Counter Schemes/i)` not found (heading is `"Offers & Counter Schemes"`) | `E2E-COPY-01` — **Stale test expectation** |
| 10 | `inventory-adjustments.spec.ts:4` | Adjustment page loads and shows form | `e2e/inventory-adjustments.spec.ts:6` — 60s timeout on `input[name="email"]` (line 9 also asserts `/home`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 11 | `inventory-adjustments.spec.ts:19` | Rejects zero quantity via HTML5 validation | `e2e/inventory-adjustments.spec.ts:21` — Same (`input[name="email"]` + `/home`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 12 | `inventory-adjustments.spec.ts:48` | Unauthorized user cannot access adjustment page | `e2e/inventory-adjustments.spec.ts:52` — Same (`input[name="email"]`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 13 | `inventory-adjustments.spec.ts:63` | Back to Inventory link is present | `e2e/inventory-adjustments.spec.ts:65` — Same (`input[name="email"]` + `/home`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 14 | `inventory-receipts.spec.ts:4` | Receipt page loads and shows form | `e2e/inventory-receipts.spec.ts:6` — Same (`input[name="email"]` + `/home`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 15 | `inventory-receipts.spec.ts:16` | Rejects invalid quantity | `e2e/inventory-receipts.spec.ts:18` — Same (`input[name="email"]` + `/home`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 16 | `inventory-receipts.spec.ts:51` | Unauthorized user cannot access page | `e2e/inventory-receipts.spec.ts:53` — Same (`input[name="email"]`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 17 | `inventory.spec.ts:4` | Owner can view inventory, perform a receipt, and see the movement | `e2e/inventory.spec.ts:7` — Same (`input[name="email"]` + line 12 `/home`) | `UI-FORM-01` — **Missing `name` attr + stale `/home`** |
| 18 | `login.spec.ts:287` | is usable at desktop 1920x1080 | `e2e/login.spec.ts:374` — password reveal `42.671875px` < `44px` (`globals.css:6` `zoom: 0.97`) | `UI-ZOOM-01` — **Actual UI/CSS defect** |
| 19 | `login.spec.ts:287` | is usable at desktop 1440x900 | `e2e/login.spec.ts:374` — Same (`42.671875px`) | `UI-ZOOM-01` — **Actual UI/CSS defect** |
| 20 | `login.spec.ts:287` | is usable at desktop 1280x720 | `e2e/login.spec.ts:374` — Same (`42.671875px`) | `UI-ZOOM-01` — **Actual UI/CSS defect** |
| 21 | `login.spec.ts:287` | is usable at laptop 1366x680 | `e2e/login.spec.ts:374` — Same (`42.671875px`) | `UI-ZOOM-01` — **Actual UI/CSS defect** |
| 22 | `login.spec.ts:287` | is usable at mobile 390x844 | `e2e/login.spec.ts:374` — Same (`42.671875px`) | `UI-ZOOM-01` — **Actual UI/CSS defect** |
| 23 | `login.spec.ts:287` | is usable at mobile 375x812 | `e2e/login.spec.ts:374` — Same (`42.671875px`) | `UI-ZOOM-01` — **Actual UI/CSS defect** |
| 24 | `payment-click-repro.spec.ts:39` | the Payment button takes a real mouse click at 1920x1080 | `e2e/payment-click-repro.spec.ts:76` — `box 755px < content 776px` (~`0.97x` from `globals.css:6` `zoom: 0.97`) | `UI-ZOOM-01` — **Actual UI/CSS defect** |
| 25 | `payment-click-repro.spec.ts:39` | the Payment button takes a real mouse click at 1440x900 | `e2e/terminal.ts:89` — 180s timeout clicking `E2E-TILL` picker detached when `/till` auto-resumed active shift | `E2E-HELPER-01` — **Stale test helper race** |
| 26 | `payment-click-repro.spec.ts:39` | the Payment button takes a real mouse click at 1280x720 | `e2e/payment-click-repro.spec.ts:76` — `box 406px < content 416px` (~`0.97x` from `globals.css:6` `zoom: 0.97`) | `UI-ZOOM-01` — **Actual UI/CSS defect** |
| 27 | `payment-click-repro.spec.ts:39` | the Payment button takes a real mouse click at 1366x680 small laptop | `e2e/terminal.ts:88` — `E2E-TILL` picker absent because shift already auto-resumed (`Shift Active Live`) | `E2E-HELPER-01` — **Stale test helper race** |
| 28 | `till-interaction.spec.ts:35` | F9 completes a sale without touching the mouse | `e2e/terminal.ts:89` — `element was detached from the DOM, retrying` (auto-resumed shift hid picker) | `E2E-HELPER-01` — **Stale test helper race** |
| 29 | `till-interaction.spec.ts:51` | F2 returns focus to the scan field from anywhere | `e2e/terminal.ts:89` — Same DOM-detach race | `E2E-HELPER-01` — **Stale test helper race** |
| 30 | `till-interaction.spec.ts:92` | an unanswered sale is never reported as a failure | `e2e/terminal.ts:88` — `E2E-TILL` picker absent because shift already auto-resumed (`Shift Active Live`) | `E2E-HELPER-01` — **Stale test helper race** |
| 31 | `till-interaction.spec.ts:125` | a closed shift stops selling | `e2e/till-interaction.spec.ts:129` — `Close shift` button hidden inside collapsed `<details>` (`SessionPanel.tsx:290-306`) | `E2E-DETAILS-01` — **Stale test expectation** |
| 32 | `till-journey.spec.ts:38` | a merchant adds a terminal, pairs it, and rings up a real sale | `e2e/till-journey.spec.ts:191` — Terminal added, paired & live sale succeeded; final `Close shift` hidden inside `<details>` (`SessionPanel.tsx:290-306`) | `E2E-DETAILS-01` — **Stale test expectation** |
| 33 | `ux.spec.ts:33` | the till's own controls meet a 44px touch target | `e2e/ux.spec.ts:51` — `["Cash (43px)", "UPI (43px)", "Card (43px)"]` (`44px × 0.97` from `globals.css:6`) | `UI-ZOOM-01` — **Actual UI/CSS defect** |

---

## 4. Proposed Remediation Sequence (Not Applied — Pending Owner Approval)

1. **Fix Real UI/HTML Defects First (Zero Test Weakening):**
   - Remove `zoom: 0.97` / `-moz-transform: scale(0.97)` from `apps/web/src/app/globals.css:5-9` -> restores genuine `44px` WCAG touch targets and accurate bounding-box geometry (**fixes 9 E2E tests**).
   - Add `name="email"` and `name="password"` attributes to `<input>` elements in `apps/web/src/app/auth/login/LoginForm.tsx:214,237` (matching line 252 comment for password-manager compatibility).
2. **Align Stale E2E Specs & Helpers (Without Weakening Any Assertion):**
   - Update legacy `/home` expectations to `/dashboard` (and reuse `signIn(page)` from `e2e/auth.ts`) across `catalog`, `dashboard`, `customers`, `inventory-adjustments`, `inventory-receipts`, and `inventory` specs (**fixes 13 E2E tests**).
   - Update `e2e/terminal.ts:openShift()` to check whether `Shift Active` / `shiftOpen` is already rendered before attempting to click the terminal picker (**fixes 5 E2E tests**).
   - Expand `<summary>Quick close without counting</summary>` before clicking `Close shift` in `till-interaction.spec.ts:129` and `till-journey.spec.ts:191` (**fixes 2 E2E tests**).
   - Align copy assertions (`"Dashboard / Products"`, `"Offers & Counter Schemes"`) and pass `id: randomUUID()` in `customerProfile.spec.ts:35` (**fixes 4 E2E tests**).
