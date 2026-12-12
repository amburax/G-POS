# AMBURAX G-POS — Easy-UI, Codebase & Security Master Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Transform the AMBURAX G-POS counter experience into an ultra-fast, friction-free, and intuitive retail interface ("Easy-UI") with zero-click barcode scanning, 1-touch cash math, mobile cart drawers, and non-blocking notifications, while securing data exports against CSV injection and hardening HTTP headers.

**Architecture:** Decompose the monolithic POS experience into modular, memoized React 19 / Next.js client components (`usePosKeyboard`, `QuickCashCalculator`, `CartMobileDrawer`, `ToastProvider`), enforce defense-in-depth sanitization on data export streams, and enforce CSP headers via `next.config.mjs`.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5.6, Tailwind CSS v3/v4, Vitest, Playwright.

---

## Task 1: Security — CSV Formula Injection Defense

**Files:**
- Create: `apps/web/src/test/csvSanitizer.test.ts`
- Modify: `apps/web/src/lib/csv.ts`

**Step 1: Write the failing test**
Create `apps/web/src/test/csvSanitizer.test.ts` asserting that strings starting with formula trigger characters (`=`, `+`, `-`, `@`, `\t`, `\r`) are escaped with a leading apostrophe (`'`), preventing DDE formula execution in Excel while preserving standard alphanumeric strings and numbers.

**Step 2: Run test to verify failure**
Run `npx vitest run src/test/csvSanitizer.test.ts`
Expected: FAIL (helper function not yet implemented or not escaping triggers).

**Step 3: Implement minimal sanitization in `csv.ts`**
Update `escapeCsvCell(value: unknown): string` in `apps/web/src/lib/csv.ts` to prepend `'` if string starts with formula trigger characters.

**Step 4: Run test to verify pass**
Run `npx vitest run src/test/csvSanitizer.test.ts`
Expected: PASS.

---

## Task 2: Security — HTTP Security Headers & Content Security Policy (CSP)

**Files:**
- Modify: `apps/web/next.config.mjs`
- Test: `apps/web/src/test/securityHeaders.test.ts`

**Step 1: Write test for security headers**
Create `apps/web/src/test/securityHeaders.test.ts` reading `next.config.mjs` and asserting that `headers()` config defines `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.

**Step 2: Run test to verify failure**
Run `npx vitest run src/test/securityHeaders.test.ts`
Expected: FAIL.

**Step 3: Update `next.config.mjs`**
Add security headers array to `next.config.mjs`.

**Step 4: Run test to verify pass**
Run `npx vitest run src/test/securityHeaders.test.ts`
Expected: PASS.

---

## Task 3: Easy-UI — Global Hardware Barcode Buffer & Keyboard Shortcuts Hook (`usePosKeyboard`)

**Files:**
- Create: `apps/web/src/client/pos/usePosKeyboard.ts`
- Create: `apps/web/src/test/usePosKeyboard.test.ts`
- Modify: `apps/web/src/app/(app)/pos/PosTerminal.tsx`

**Step 1: Write unit test for `usePosKeyboard`**
Verify that:
1. Fast keystrokes (< 35ms delta between keys ending in `Enter`) are detected as barcode scanner input and delivered to `onBarcodeScan(code)`.
2. Standard F-keys (F1–F12) trigger their designated callbacks (`onSearchFocus`, `onHoldBill`, `onRetrieveBill`, `onCustomerPicker`, `onOfferModal`, `onQuickCash`, `onQuickUpi`, `onCompleteSale`, etc.).
3. `Escape` dismisses the top active modal.
4. Keystrokes inside inputs (except when scanner prefix triggers) are not swallowed.

**Step 2: Implement `usePosKeyboard.ts`**
Extract and modernize the keyboard and barcode buffer logic into a dedicated, reusable custom hook.

**Step 3: Integrate with `PosTerminal.tsx`**
Wire `usePosKeyboard` into `PosTerminal.tsx`, eliminating duplicate keydown listeners and dead F-key badges.

**Step 4: Run test to verify pass**
Run `npx vitest run src/test/usePosKeyboard.test.ts`
Expected: PASS.

---

## Task 4: Easy-UI — Cashier Quick Cash Chips & Real-Time Change Guidance

**Files:**
- Create: `apps/web/src/client/pos/QuickCashCalculator.tsx`
- Create: `apps/web/src/test/quickCashCalculator.test.ts`
- Modify: `apps/web/src/app/(app)/pos/PosTerminal.tsx`

**Step 1: Write unit test for `QuickCashCalculator`**
Verify that:
1. Quick cash preset chips (`[Exact]`, `[₹500]`, `[₹1000]`, `[₹2000]`) correctly update tendered amount.
2. Denomination buttons (next ₹100, next ₹500 above bill total) are calculated accurately.
3. Balance calculation correctly displays:
   - Green bold text: "Change Due: ₹XXX" when `tendered > total`.
   - Rose bold text: "Short by: ₹XXX" when `tendered < total`.
   - Neutral text: "Exact Amount" when `tendered === total`.

**Step 2: Implement `QuickCashCalculator.tsx`**
Build a clean, high-contrast visual component with generous 48px touch targets and instant keyboard focus.

**Step 3: Integrate into checkout drawer/panel in `PosTerminal.tsx`**
Embed `QuickCashCalculator` directly into the Cash payment flow.

**Step 4: Run test to verify pass**
Run `npx vitest run src/test/quickCashCalculator.test.ts`
Expected: PASS.

---

## Task 5: Easy-UI — Responsive Mobile & Tablet Sliding Cart Drawer (`CartMobileDrawer`)

**Files:**
- Create: `apps/web/src/client/pos/CartMobileDrawer.tsx`
- Create: `apps/web/src/test/cartMobileDrawer.test.ts`
- Modify: `apps/web/src/app/(app)/pos/PosTerminal.tsx`

**Step 1: Write test for `CartMobileDrawer`**
Verify that:
1. On viewports below `1024px`, floating sticky bottom bar renders: items count, total price, and "Review Cart & Pay" button.
2. Clicking button opens the full-height slide-up sheet containing line items, steppers, and payment triggers.
3. Touch targets for quantity buttons (`+` / `-`) meet minimum 44px WCAG touch criteria.

**Step 2: Implement `CartMobileDrawer.tsx`**
Build accessible bottom sheet with smooth CSS slide animation and overlay backdrop.

**Step 3: Integrate into `PosTerminal.tsx`**
Render `CartMobileDrawer` conditionally for mobile/tablet responsive breakpoints.

**Step 4: Run test to verify pass**
Run `npx vitest run src/test/cartMobileDrawer.test.ts`
Expected: PASS.

---

## Task 6: Easy-UI — Non-Blocking Toast Notification System

**Files:**
- Create: `apps/web/src/client/ui/PosToast.tsx`
- Create: `apps/web/src/test/posToast.test.ts`
- Modify: `apps/web/src/app/(app)/pos/RetrieveBillModal.tsx`

**Step 1: Write test for `PosToast`**
Verify that:
1. Toasts can be dispatched with types `success`, `warning`, `error`, `info`.
2. Toasts auto-dismiss after configurable TTL (e.g., 3500ms).
3. Toasts support optional action button (e.g. "Undo").
4. Screen readers receive live region announcements (`role="status"` / `role="alert"`).

**Step 2: Implement `PosToast.tsx`**
Build accessible, zero-dependency lightweight toast container and hook (`usePosToast`).

**Step 3: Replace `alert()` and `confirm()` in `RetrieveBillModal.tsx`**
Replace blocking browser popups with non-blocking toast notifications and modal confirmations.

**Step 4: Run test to verify pass**
Run `npx vitest run src/test/posToast.test.ts`
Expected: PASS.

---

## Task 7: Codebase Optimization — Dynamic Lazy-Loading for Heavy Libraries

**Files:**
- Modify: `apps/web/src/app/(app)/inventory/import/ImportClient.tsx`
- Test: Static import audit & unit verification

**Step 1: Check static bundle import**
Identify static import of `xlsx` in `ImportClient.tsx`.

**Step 2: Convert to dynamic import**
Wrap `XLSX.read` in dynamic `await import("xlsx")`.

**Step 3: Verify build / import functionality**
Execute unit test confirming spreadsheet parser executes without bundling 7.5MB into main vendor chunk.

---

## Task 8: Full Regression & Qualification Execution

**Files:**
- Run Vitest unit suite (`vitest.config.ts`)
- Run Vitest integration suite (`vitest.integration.config.ts`)
- Run Playwright E2E targeted specs (`login`, `dashboard`, `ux`, `till-interaction`)

---

## Task 9: Update Governance Registers

**Files:**
- Update `qa-assessment/MASTER_AGENT_TASK_REGISTER.md`
- Update `qa-assessment/PROJECT-ESTIMATION-DASHBOARD.md`
- Author `qa-assessment/PHASE-C.5-EASY-UI-SECURITY-REPORT.md`
