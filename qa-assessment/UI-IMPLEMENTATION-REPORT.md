# AMBURAX G-POS — UI/UX Engineering & Design System Audit Report

**Report ID:** AMB-UI-001  
**Version:** 1.0.0 — Comprehensive Phase A Read-Only UI/UX Discovery & Implementation Audit  
**Date:** 2026-11-17  
**System:** AMBURAX G-POS (Enterprise Garment & Multi-Store Retail Platform)  
**Target Viewports:** 1920×1080 (Cashier Monitor), 1366×768 (Touch POS Terminal), 1280×1024 (Standard Counter), 390×844 (Mobile Assistant)  
**Auditor:** Agent 02 — UI/UX Engineer  
**Mode:** Static public source code inspection, component lifecycle analysis, accessibility evaluation (WCAG 2.2 AA), touch target measurement, keyboard event tracing, and design token reconciliation. No application source files were modified during this Phase A audit.

---

## Executive Summary

This report delivers the comprehensive **Phase A UI/UX Engineering and Design System Audit** for AMBURAX G-POS. The audit evaluated all active frontend user interfaces across `apps/web/src/` alongside the design system specifications in `PROJECT-DOCUMENTATION/02-UI-UX-Design/` (`01-DESIGN-SYSTEM-AND-TOKENS.md`, `02-SCREEN-INVENTORY-AND-FLOWS.md`, `03-ACCESSIBILITY-AND-KEYBOARD-WORKFLOWS.md`) and prior QA reports (`FULL-UI-STABILIZATION-REPORT.md`, `UI-CORRECTION-PASS-F8-F12.md`, `LOCALHOST-CHROME-QA-REPORT.md`).

AMBURAX G-POS exhibits impressive engineering rigor in specific user-experience domains:
1. **Compositor-Only Zero-Dependency Motion Layer**: Smooth CSS keyframe animations (`amb-pop-in`, `amb-fade-in`, `amb-line-in`, `amb-lift`, `amb-press`, `amb-skeleton`) with strict compliance to `@media (prefers-reduced-motion: reduce)`, ensuring budget hardware never drops frames.
2. **Accessible Form Steppers**: The onboarding experience (`/onboarding/*`, `AuthFrame.tsx`) implements accessible semantic `<ol>` ordered progress lists with screen-reader text (`aria-current="step"`).
3. **Financial Stringency & Real-Time Cashier Guidance**: Cash register forms (`RegisterForms.tsx`) leverage React 19 `useActionState` with instant balance delta feedback (`Change due` in emerald, `Short by` in rose, `Exact` in neutral).

However, the audit identified **severe structural UI/UX deficiencies, keyboard workflow collisions, modal accessibility failures, and a dual-terminal architectural schism** that directly threaten counter checkout speed, touch ergonomics, and WCAG 2.2 Level AA compliance in high-throughput retail stores.

---

## UI/UX Scorecard & Maturity Matrix

| Assessment Domain | Specification Benchmark | Current Production State | Grade | Status / Severity |
|---|---|---|:---:|:---:|
| **Terminal Architecture** | Unified Retail POS terminal | Competing dual terminals (`/pos` vs `/till`) with divergent tokens and hooks | **D+** | **CRITICAL (P0)** |
| **Keyboard-Driven POS** | 100% mouse-free (F1–F12 mapped per AMB-DES-003) | Discrepancies on F1, F5, F7, F9; F2, F3, F4, F10–F12 unhandled in window key listener | **D** | **CRITICAL (P0)** |
| **Barcode Scanner Ergonomics** | Auto-focus on load, global hardware wedge buffering | Focus lost on blur; no initial autofocus; keystrokes dropped if clicked away | **C-** | **HIGH (P1)** |
| **Modal Ergonomics & Dialogs** | Radix UI accessible dialogs with focus trap & Esc | `@radix-ui/react-dialog` unused; hand-rolled divs; no focus traps; Esc fails on 4 modals | **F** | **HIGH (P1)** |
| **Notification & Feedback** | Design-system toasts & non-blocking announcements | Zero toast framework; native blocking `window.alert()` & `window.confirm()` used | **F** | **HIGH (P1)** |
| **Touch Targets (WCAG 2.5.5/8)** | Min 44×44px for touchscreens, 24×24px with spacing | Cart `+`/`-` buttons shrink to 24×24px on desktop touch monitors (`lg:w-6 lg:h-6`) | **C-** | **MEDIUM (P2)** |
| **Mobile Responsiveness (390px)** | Dedicated bottom sheet / drawer cart | Vertically stacked 680px checkout below product grid; cashier cannot see cart total | **C** | **HIGH (P1)** |
| **Design Tokens & CSS Framework** | Tailwind CSS v4 CSS-first design tokens | Tailwind v3.4.13 with 3 divergent token eras (`amb-*`, F1 `--color-*`, raw hexes) | **C+** | **MEDIUM (P2)** |
| **Component Architecture** | Modular, testable component tree (<300 LOC/file) | Monolithic anti-pattern: `PosTerminal.tsx` is **3,689 LOC** in a single client file | **D-** | **HIGH (P1)** |
| **Offline UX & Sync Feedback** | Transparent offline queueing with optimistic badge | `OfflineIndicatorPill` claims "Saved locally", but `completeSale()` fails with network error | **D** | **HIGH (P1)** |
| **Accessible HTML Semantics** | Semantic table/grid for cart, accessible names | Cart table is `div` grid; close buttons in 5 modals lack `aria-label` | **C-** | **HIGH (P1)** |

---

## 1. The Dual-Terminal Architectural Schism: `/pos` vs `/till`

A fundamental contradiction in the repository is the coexistence of two completely separate and conflicting POS terminal implementations:

```mermaid
flowchart TD
    subgraph Route: /pos ["Route: /pos (PosTerminal.tsx - 3,689 LOC)"]
        A1[Tile-Based Visual Catalogue Grid]
        A2[Ad-Hoc Tailwind v3 + F1 Tokens]
        A3[Direct Imperative fetch to /api/v1/sales]
        A4[Inline Split Accordion & Promotional Engine]
        A5[Custom Hand-Rolled Modals Without Focus Trapping]
        A6[Missing Global Hardware Wedge Buffer]
    end

    subgraph Route: /till ["Route: /till (TillWorkspace.tsx - 317 LOC)"]
        B1[Modular Subcomponents: ScanBar, BillPanel, PaymentPanel]
        B2[Legacy amb-* Tokens: bg-amb-surface, text-amb-ink]
        B3[State Managed by useTill Hook]
        B4[Dedicated StatusRail & Shift Gating]
        B5[Global Keyboard Wedge Buffer Interceptor]
        B6[F2=Scan, F4=Customer, F9=Tender Shortcuts]
    end

    Conflict[Architectural Collision: Dual Source of Truth for Cashier Operations]
    A1 -.-> Conflict
    B1 -.-> Conflict
```

### Detailed Structural Comparison:

| Feature Dimension | `/pos` (`PosTerminal.tsx`) | `/till` (`TillWorkspace.tsx`) | Impact & Assessment |
|---|---|---|---|
| **Primary Route** | `/pos` | `/till` | Two competing navigation items confusion for floor cashiers |
| **Component Size** | 3,689 lines (monolith) | 317 lines (orchestrator + 8 subcomponents) | `/pos` has massive re-render overhead; `/till` is clean |
| **Design Token System** | Tailwind v3 (`slate-900`, `sky-700`) + F1 | Legacy tokens (`bg-amb-surface`, `text-amb-ink`) | Inconsistent branding and design language across terminals |
| **Keyboard Wedge Auto-Focus** | **Absent**: relies on `searchInput.current?.focus()` | **Present**: interceptor catches keystrokes and routes to scanner | Cashiers on `/pos` drop barcode scans if focus moves away |
| **State Management** | Monolithic local `useState` (40+ hook instances) | Structured `useTill` custom hook | `/pos` cannot be unit-tested without rendering 3.6k LOC |
| **Hold / Retrieve Cart** | Proposal F13 (`RetrieveBillModal` + `handleHoldBill`) | Unimplemented | Feature disparity between surfaces |
| **Hardware Integration** | Esc/POS Thermal Printer & Camera Scanner modals | Basic print triggers | Disconnected hardware interfaces |

**Engineering Recommendation:** Deprecate `/till` as an independent route. Migrate the superior hardware keyboard wedge interceptor from `TillWorkspace.tsx:125-140` into `/pos`, and decompose `PosTerminal.tsx` into modular subcomponents matching `/till`'s clean architecture.

---

## 2. Keyboard-Driven POS Workflows & Focus Management

Cashiers in high-throughput apparel and retail stores operate almost exclusively via physical keyboards, tenkey numeric pads, and handheld barcode scanners. The project specification `AMB-DES-003` mandates a 100% mouse-free workflow.

### 2.1 Master Shortcut Collision & Discrepancy Matrix

A line-by-line comparison between the **Design Specification (`AMB-DES-003`)**, the **In-App POS Help Cheat Sheet (`PosHelpModal.tsx`)**, the **Visible Button Hotkey Badges (`ActionBtn`)**, and the **Actual Window Key Listeners in `PosTerminal.tsx`**:

| Key | AMB-DES-003 Spec | In-App Help (`PosHelpModal`) | Visual UI Badge (`ActionBtn`) | Actual Handler in Code (`PosTerminal.tsx`) | Status & Defect Analysis |
|:---:|---|---|---|---|---|
| **F1** | Focus Catalog Search Box | Help Cheat Sheet | — | `setHelpModalOpen((o) => !o)` (L1270) | **CRITICAL COLLISION**: Cashier pressing F1 to search opens Help modal instead! |
| **F2** | Focus Barcode Scanner Input | Product Search / Scan | — | **NO HANDLER** (Unbound) | **DEAD KEY**: Claimed in help, but has no keydown listener! |
| **F3** | Customer Selection / Khata | Hold Bill | `Hold Bill (F3)` (L1830) | **NO HANDLER** (Unbound) | **DEAD HOTKEY**: Button says "F3", but pressing F3 does nothing! |
| **F4** | Hold / Recall Cart Modal | Retrieve Bill | `Retrieve Bill (F4)` (L1831) | **NO HANDLER** (Unbound) | **DEAD HOTKEY**: Button says "F4", but pressing F4 does nothing! |
| **F5** | Refresh Terminal & Cache | New / Select Customer | `New Customer (F5)` (L1832) | `openPicker(true, "new")` (L1228) | **COLLISION**: F5 triggers browser reload unless intercepted; in code it opens new customer instead of refresh. |
| **F6** | Offers / Promos Modal | Apply Offer / Coupon | `Apply Offer (F6)` (L1833) | `setOfferModalOpen((o) => !o)` (L1238) | **MATCH**: Properly opens/closes `ApplyOfferModal`. |
| **F7** | Split Tender Payment Modal | Sales Person Attribution | `Sales Person (F7)` (L1837) | `setSalesPersonModalOpen((o) => !o)` (L1248) | **COLLISION**: Spec says F7 is Split Tender; code and badge map F7 to Salesperson! |
| **F8** | Complete Sale / Checkout | Complete / Tender Sale | `Complete Sale (F8)` (L2623) | `button.click()` on `#complete-sale-btn` (L1258) | **MATCH**: Correctly triggers sale submission with validation gates. |
| **F9** | Salesperson Attribution | Open Cash Drawer | — | `playPosBeep("drawer")` (L1273) | **COLLISION**: Spec says F9 is Salesperson; code plays drawer kick sound! |
| **F10** | Bill Discount Modal | — | — | **NO HANDLER** (Unbound) | Missing shortcut handler for bill discount. |
| **F11** | More Actions / Drawer Kick | — | — | **NO HANDLER** (Unbound) | Missing shortcut handler for More Actions. |
| **F12** | Keyboard Help Reference | — | — | **NO HANDLER** (Unbound) | Spec says F12 is Help; code mapped Help to F1. |
| **Esc** | Dismiss Active Modal | Dismiss Modal / Clear | — | Implemented partially | Handled in `RetrieveBillModal`, but missing in `PosHelpModal`, `MoreActionsModal`, `ApplyOfferModal`, `LineDiscountModal`! |

### 2.2 Barcode Scanner Auto-Focus & Keystroke Interception Defect

Hardware USB/Bluetooth barcode scanners emulate HID keyboard wedges: they output barcode digits at 10–25ms intervals followed by an ASCII Carriage Return (`Enter`).

#### Root Cause Analysis in `PosTerminal.tsx`:
```tsx
// PosTerminal.tsx: Lines 1359-1371
<input
  ref={searchInput}
  value={query}
  onChange={(e) => setQuery(e.target.value)}
  onKeyDown={(e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    void scanFromSearch();
  }}
  aria-label="Search products"
  placeholder="Search products by name, SKU, barcode..."
  className="h-11 w-full rounded-lg border border-slate-200..."
/>
```
1. **No Mount Autofocus**: When `/pos` renders, `searchInput` is neither given `autoFocus` nor focused in a `useEffect`. If a cashier scans a garment immediately upon screen load, all barcode characters are lost.
2. **Focus Wandering**: If the cashier clicks anywhere else on the screen (e.g. clicking a category chip, selecting a customer, adjusting quantity, or closing a modal), focus leaves the search input. Subsequent physical barcode scans are swallowed or trigger unintended buttons.
3. **Missing Wedge Buffer**: Unlike `TillWorkspace.tsx` which has a global `window.addEventListener("keydown")` listener that forwards any non-text printable keystroke to `scanRef.current?.focus()`, `PosTerminal.tsx` has no such fallback.

---

## 3. Modal Ergonomics, Dialogs & Notification Architecture

### 3.1 Unused Radix UI Primitives & Hand-Rolled Dialog Anti-Pattern

`apps/web/package.json` includes `@radix-ui/react-dialog: ^1.1.23`. However, a comprehensive repository scan reveals **zero imports of `@radix-ui/react-dialog`**.

Instead, every modal in the POS terminal is hand-rolled using raw `<div>` tags:
- `apps/web/src/app/(app)/pos/RetrieveBillModal.tsx`
- `apps/web/src/app/(app)/pos/ApplyOfferModal.tsx`
- `apps/web/src/app/(app)/pos/MoreActionsModal.tsx`
- `apps/web/src/app/(app)/pos/PosHelpModal.tsx`
- `apps/web/src/app/(app)/pos/LineDiscountModal.tsx`
- `apps/web/src/app/(app)/pos/SalesPersonModal.tsx`
- `apps/web/src/client/hardware/ThermalPrinterModal.tsx`
- `apps/web/src/client/hardware/CameraBarcodeScannerModal.tsx`

### 3.2 Modal Ergonomics & Accessibility Defect Breakdown

| Modal Component | Has `role="dialog"` | Has `aria-modal="true"` | Focus Trapped (Tab / Shift+Tab) | `Escape` Key Dismissal | Accessible Close Button (`aria-label`) | Autofocus First Element |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `RetrieveBillModal` | Yes | Yes | **NO (Escapes to page)** | Yes (L79) | Yes (`aria-label="Close held bills"`) | Yes (`autoFocus` on ✕) |
| `ApplyOfferModal` | Yes | Yes | **NO (Escapes to page)** | **NO (Esc key inert)** | **NO (Missing label, L150)** | **NO** |
| `MoreActionsModal` | Yes | Yes | **NO (Escapes to page)** | **NO (Esc key inert)** | **NO (Missing label, L116)** | **NO** |
| `PosHelpModal` | Yes | Yes | **NO (Escapes to page)** | **NO (Esc key inert, L73 claims otherwise)** | **NO (Missing label, L50)** | **NO** |
| `LineDiscountModal`| Yes | Yes | **NO (Escapes to page)** | **NO (Esc key inert)** | **NO (Missing label, L114)** | **NO** |
| `SalesPersonModal` | Yes | Yes | **NO (Escapes to page)** | **NO (Esc key inert)** | **NO (Missing label, L76)** | **NO** |
| `SaleSuccess` | Yes | Yes | **NO (Escapes to page)** | Yes | Yes | Yes (`success-print`) |

#### Specific Critical Failures:
1. **Focus Trapping Deficit (WCAG 2.4.3 / 2.1.2)**: In all 8 modals, pressing `Tab` repeatedly cycles keyboard focus outside the modal into background POS elements (such as catalogue tiles, cart buttons, and shell navigation), causing accidental background mutations while a modal is visually overlaying the screen.
2. **False Escape affordance in `PosHelpModal.tsx`**: Line 73 visibly informs the cashier: `Press Esc to dismiss this modal anytime`. However, `PosHelpModal.tsx` contains no `keydown` event listener for `Escape`! Pressing `Esc` leaves the cashier stranded until they reach for a mouse.
3. **Accessibility Violation: Unlabeled Icon Buttons (WCAG 4.1.2)**: Close buttons across `ApplyOfferModal`, `MoreActionsModal`, `PosHelpModal`, `LineDiscountModal`, and `SalesPersonModal` render:
   ```tsx
   <button type="button" onClick={props.onClose} className="...">
     <X className="h-4 w-4" />
   </button>
   ```
   Screen readers announce these controls as "Button, empty" or fail to convey their purpose entirely.

### 3.3 Native Blocking Dialogs & Toast Notification Deficit

The application completely lacks a lightweight, non-blocking toast notification system (e.g. Sonner or Radix Toast). Instead, code relies on:
1. **Thread-Blocking Browser Dialogs**:
   - `RetrieveBillModal.tsx:87`: `if (!window.confirm("Discard this held bill? Its items will not be restored.")) return;`
   - `RetrieveBillModal.tsx:118`: `alert("Stock Notice:\n" + data.warnings.join("\n"));`
   These native dialogs halt the JavaScript engine, freeze CSS animations, prevent keyboard navigation, and cannot be custom styled to match brand aesthetics.
2. **Layout-Shifting Inline Banners**: Transient validation messages (`setCartNotice`, `setSaleError`, `actionError`) render inline `<p role="alert">` elements that inject vertical height into containers, triggering visual layout shifts (CLS) on checkout columns.

---

## 4. Touch Targets & Responsive Viewport Compliance

### 4.1 390px Mobile Viewport Layout Breakdown

On desktop screens (`lg:`), `/pos` arranges the workspace horizontally:
- **Left Panel**: Products catalogue grid (`flex-1 min-w-0`)
- **Right Aside**: Checkout & cart panel (`w-[372px] lg:w-[392px] h-full border-l`)

#### Mobile Failure Mode (`< 1024px` and specifically `390×844` iPhone Viewport):
```tsx
// PosTerminal.tsx: Lines 1293, 1300, 1853
<div className="flex h-[calc(100vh-68px)] w-full flex-col overflow-y-auto bg-slate-100/70 lg:flex-row lg:overflow-hidden">
  <section aria-label="Products" className="flex min-w-0 shrink-0 flex-col lg:min-h-0 lg:flex-1 lg:shrink">
    {/* Product Search, Categories, 36 Product Tiles, Quick Actions */}
  </section>
  <aside aria-label="Checkout" className="relative flex h-[680px] w-full shrink-0 flex-col border-t border-slate-200 bg-white lg:h-full lg:w-[372px]">
    {/* Cart Items, Payment Method Buttons, Split Rows, Complete Sale */}
  </aside>
</div>
```

```
┌──────────────────────────────────────────────┐
│  MOBILE 390px SCREEN (0px - 844px)           │
│  - Mode Tabs & Search Bar                    │
│  - Category Chips                            │
│  - 36 Catalog Product Tiles (Scrolls Down)   │
│  - Quick Actions                             │
│                                              │
│  ------------------------------------------  │
│  [BELOW THE FOLD - 800px+ SCROLL REQUIRED]   │
│  - Cart Header (Items Count)                 │
│  - Cart Table Rows                           │
│  - Tender Radios (Cash, UPI, Card, Split)    │
│  - Complete Sale Button                      │
└──────────────────────────────────────────────┘
```

**Consequences on Floor Staff:**
- Tapping a product tile adds it to the cart, but provides **zero visible confirmation** on the mobile viewport because the cart is positioned 900px down the page.
- There is no floating bottom cart bar (e.g. `[🛒 3 Items · ₹4,299 | View Cart →]`).
- A mobile salesperson assisting a customer must manually scroll through the entire product catalog down to the bottom 680px container just to review cart lines or press "Complete Sale".

### 4.2 Touch Target Dimensions (WCAG 2.5.5 / 2.5.8 vs 24px Counter Buttons)

WCAG 2.2 Success Criterion 2.5.8 (Target Size Minimum, Level AA) requires interactive targets to be at least **24×24 CSS pixels** with adequate spacing, while Criterion 2.5.5 (Level AAA) and hardware touch guidelines require **44×44 CSS pixels**.

#### Cart Line Quantity Adjusters:
```tsx
// PosTerminal.tsx: Lines 2029-2049
<div className="flex min-h-11 lg:h-6 shrink-0 items-center justify-self-end overflow-hidden rounded-md border border-slate-200 bg-white">
  <button
    type="button"
    onClick={() => setQuantity(line.variantId, line.quantity - 1)}
    aria-label={`Decrease quantity of ${line.productName}`}
    className="amb-focus flex min-h-11 min-w-11 lg:h-full lg:w-6 lg:min-h-0 lg:min-w-0 cursor-pointer items-center justify-center text-sky-700..."
  >
    <Minus className="h-3.5 w-3.5" />
  </button>
  <span className="flex h-full w-8 items-center justify-center border-x border-slate-200 text-[12px] font-semibold tabular-nums">
    {line.quantity}
  </span>
  <button
    type="button"
    onClick={() => setQuantity(line.variantId, line.quantity + 1)}
    aria-label={`Increase quantity of ${line.productName}`}
    className="amb-focus flex min-h-11 min-w-11 lg:h-full lg:w-6 lg:min-h-0 lg:min-w-0 cursor-pointer items-center justify-center text-sky-700..."
  >
    <Plus className="h-3.5 w-3.5" />
  </button>
</div>
```

**Evaluation on Hardware Monitors:**
- Notice that while mobile (`<lg`) receives `min-h-11 min-w-11` (44×44px), desktop and tablet displays (`lg:`) constrain the buttons to `lg:w-6 lg:h-6` (**24×24px**).
- Counter touchscreens (e.g. 15.6" all-in-one POS terminals at 1920×1080 or 1366×768) are classified by Tailwind as `lg:`!
- In an actual cashier station, cashiers touch this counter screen with their fingers. A **24×24px target** on a counter monitor causes severe mis-taps (hitting `Minus` when attempting `Plus`, or clicking the adjacent row).

---

## 5. Loading, Error, Empty & Offline State Handling

### 5.1 Offline Disconnect: `OfflineIndicatorPill` vs `completeSale()` Error Failure

A critical architectural and user-experience defect exists in the offline selling workflow:

```mermaid
sequenceDiagram
    autonumber
    actor Cashier
    participant Terminal as PosTerminal.tsx
    participant Pill as OfflineIndicatorPill.tsx
    participant DB as offlineDb (IndexedDB)
    participant Server as /api/v1/sales

    Note over Cashier,Pill: Internet connection drops (navigator.onLine = false)
    Pill->>Pill: Animates amber pulse: "Offline Mode. Sales saved locally."
    Cashier->>Terminal: Scans items, selects Cash, presses Complete Sale (F8)
    Terminal->>Server: fetch("/api/v1/sales") [Direct Network Request]
    Server--xTerminal: TypeError: Failed to fetch (Network Down)
    Terminal->>Terminal: catch block triggers L1213-1215
    Terminal->>Cashier: Red Banner: "We couldn't reach the server. Check the connection..."
    Note over Terminal,DB: Sale IS NOT saved to IndexedDB! Cart remains stranded!
```

#### Detailed Code Evidence:
1. In `OfflineIndicatorPill.tsx` (Lines 74–92), the UI displays:
   `Operating in Offline Mode. Sales saved locally.`
2. In `PosTerminal.tsx:completeSale` (Lines 1120–1218):
   ```tsx
   try {
     const res = await fetch("/api/v1/sales", { ... });
     ...
   } catch {
     setSaleError("We couldn't reach the server. Check the connection and press Complete sale again - this will not charge twice.");
   } finally {
     setSubmitting(false);
   }
   ```
3. `completeSale()` contains **zero integration with `offlineDb.ts` or `saveOfflineSale()`**. It never catches the network failure to serialize the cart to IndexedDB.
4. **Result:** The cashier is reassured by the UI that offline sales are safeguarded locally, but when they press Complete Sale, the system halts with a network error and refuses to tender the transaction!

### 5.2 Loading & Empty State Evaluation

| State / Surface | Implementation Mechanism | Visual Appearance | Feedback Rating |
|---|---|---|:---:|
| **Catalog Search Loading** | `.amb-skeleton` CSS shimmer | Pulsing skeleton cards matching grid geometry | **EXCELLENT** |
| **Sale Submit Loading** | `submitting` boolean + Spinner icon | `#complete-sale-btn` disables, text reads "Completing..." | **GOOD** |
| **Empty Cart** | Vector Shopping Bag + helper copy | "Scan a barcode or pick a product to start a sale." | **EXCELLENT** |
| **Empty Catalog Search** | Centered package glyph + query echo | "No products match 'xyz'. Try searching by SKU or name." | **GOOD** |
| **Empty Held Bills (`RetrieveBillModal`)** | Centered `History` icon + explanatory text | "No held bills. There are no currently parked bills in this store." | **GOOD** |
| **Empty Cash Register (`/cash`)** | `EmptyState` component + Wallet icon | "No till open. Open a shift from the till to start taking cash." | **GOOD** |

---

## 6. Design Tokens & Tailwind CSS Architecture

### 6.1 Tailwind CSS Version & Configuration Paradigm

The project currently uses **Tailwind CSS v3.4.13** (specified in `apps/web/package.json:61`).

It has **not** migrated to **Tailwind CSS v4**. Specifically:
- Configuration is in `apps/web/tailwind.config.ts` (Tailwind v3 JavaScript configuration) rather than CSS-first `@theme` blocks.
- `apps/web/src/app/globals.css` still uses `@tailwind base; @tailwind components; @tailwind utilities;` rather than the v4 `@import "tailwindcss";`.
- `plugins: []` in `tailwind.config.ts` means utility animation packages like `tailwindcss-animate` are absent.

### 6.2 The Three-Way Token Fragmentation

The codebase currently suffers from three overlapping design token layers that conflict across components:

```
┌────────────────────────────────────────────────────────────────────────┐
│  ERA 1: Legacy AMBURAX CSS Primitives (tailwind.config.ts: L8-35)       │
│  var(--amb-surface-base), var(--amb-ink-primary), var(--amb-accent)    │
│  -> Used in: /till (TillWorkspace.tsx), older layout cards            │
├────────────────────────────────────────────────────────────────────────┤
│  ERA 2: Semantic F1 Tokens (globals.css: L20-66, tailwind.config.ts)   │
│  var(--color-bg-app), var(--color-primary: #0369a1), var(--color-border)│
│  -> Used in: /dashboard, /inventory, /cash                             │
├────────────────────────────────────────────────────────────────────────┤
│  ERA 3: Hardcoded Tailwind v3 Palette & Ad-hoc Hexes                  │
│  text-sky-700, bg-slate-100, text-slate-900, bg-brand-600, #f8faff     │
│  -> Used in: /pos (PosTerminal.tsx), /auth/login (LoginForm.tsx)       │
└────────────────────────────────────────────────────────────────────────┘
```

#### Undefined Token Bugs in Source:
In `apps/web/src/app/(app)/pos/ApplyOfferModal.tsx:160`:
```tsx
<form onSubmit={handleCreateOffer} className="mt-4 space-y-3.5 rounded-xl border border-brand-200 bg-brand-50/20 p-4">
```
In `apps/web/tailwind.config.ts:36-42`, the `brand` palette is defined as:
```ts
brand: {
  50: "#eff6ff",
  100: "#dbeafe",
  500: "#2563eb",
  600: "#1d4ed8",
  700: "#1e40af",
}
```
**Defect:** `brand-200` **does not exist** in `tailwind.config.ts`. The class `border-brand-200` is an unrecognized utility that renders as an unstyled, borderless container.

---

## 7. Accessibility Compliance (WCAG 2.2 AA Audit)

### 7.1 Semantic HTML Structure vs Div Soup in Cart Line Table

`AMB-DES-003` §2 specifies that grid rows on the cart table must implement semantic table markup or standard ARIA roles (`role="table"`, `role="row"`, `role="cell"`).

In `PosTerminal.tsx` (Lines 1970–2050):
```tsx
<div className="divide-y divide-slate-100 overflow-y-auto">
  {cart.map((line) => (
    <div key={line.variantId} className="amb-line-in grid grid-cols-[1fr_auto_auto] items-center gap-3 p-3">
      {/* Product Name, SKU, Sizing */}
      {/* Unit Rate & Line Discount */}
      {/* Quantity Stepper Buttons */}
    </div>
  ))}
</div>
```
- The cart table is constructed entirely from nested `<div>` tags with no semantic `<table|thead|tbody|tr|td>` tags and no ARIA row/cell roles.
- Assistive technologies (NVDA, JAWS, VoiceOver) cannot navigate the cart by row/column or announce column headers (Item, Rate, Qty, Total) to visually impaired cashiers.

### 7.2 Exemplary Implementation: Compositor Motion Layer

`apps/web/src/app/globals.css` (Lines 157–246) contains an exceptional, zero-dependency motion architecture that serves as an industry exemplar:
1. **Compositor Isolation**: Only `transform` and `opacity` are animated. Layout properties (`width`, `height`, `margin`, `top`) are strictly excluded, eliminating layout thrashing and reflow jank.
2. **Strict Reduced Motion Adherence**:
   ```css
   @media (prefers-reduced-motion: reduce) {
     .amb-lift, .amb-press, .amb-pop-in, .amb-fade-in, .amb-line-in, .amb-skeleton {
       animation: none !important;
       transition: none !important;
       transform: none !important;
     }
   }
   ```
   When reduced motion is enabled, all animations and transitions are instantly neutralized to 0ms without breaking layout geometry.

---

## 8. Component Duplication & Frontend Architecture Anti-Patterns

### 8.1 The Monolithic Component Anti-Pattern: `PosTerminal.tsx` (3,689 LOC)

`apps/web/src/app/(app)/pos/PosTerminal.tsx` has grown into an unmaintainable **3,689-line monolithic client component**.

It embeds:
- 40+ independent `useState` and `useRef` hooks
- 6 inline modal implementations and 8 sub-dialog wrappers
- Complex promotional evaluation (`promoEvaluation`)
- Inline cart calculation, quantity mutation, discount PIN authorization
- Esc/POS thermal receipt formatting and canvas rendering
- Digital QR code SVG rendering
- Hardware scanner bindings

**Performance Impact:**
Because all state resides in a single component, typing a single character into the search box or updating quantity causes React 19 to evaluate reconciliation across all 3,689 lines of JSX, triggering unnecessary VDOM diffing on the 36 product tiles, quick action buttons, customer card, and checkout panel.

### 8.2 Form Handling Architecture Discrepancies

Across `apps/web/src/`, form handling follows three disjointed mental models:
1. **React 19 Server Actions & `useActionState`**: Used cleanly in `cash/RegisterForms.tsx` with progressive enhancement and type-safe state transitions.
2. **Imperative Client `fetch()` with raw `useState`**: Used in `PosTerminal.tsx` and `VariantForm.tsx`, manually tracking `isSubmitting`, `error`, and `data`.
3. **Hybrid Form Submission**: Used in `LoginForm.tsx` with custom error union mappings.

There is no shared form abstraction, resulting in repetitive error-alert rendering and loading spinner implementations.

---

## 9. Prioritized Action Plan & Phased Remediation Matrix

To achieve commercial-grade reliability, 100% mouse-free cashier efficiency, and WCAG 2.2 AA certification across 1,000+ retail terminals, the following engineering tasks must be executed across Phases B, C, and D:

```mermaid
flowchart LR
    subgraph PhaseB [Phase B: Stabilization & Ergonomics]
        P0_1[Fix Keyboard Shortcuts & Unbind Conflicts]
        P0_2[Implement Global Barcode Wedge Interceptor]
        P1_1[Add Missing Aria-Labels to Modal Close Buttons]
        P1_2[Wire Escape Key Listeners on all Modals]
    end

    subgraph PhaseC [Phase C: Architecture & Mobile UX]
        P0_3[Reconcile /pos vs /till into Unified Architecture]
        P1_3[Implement Mobile 390px Sticky Cart Drawer]
        P1_4[Replace Native Alert/Confirm with Toast System]
        P1_5[Connect OfflineIndicatorPill to offlineDb]
    end

    subgraph PhaseD [Phase D: Token Consolidation & Decomp]
        P2_1[Decompose PosTerminal.tsx into Modular Subcomponents]
        P2_2[Unify Design Tokens to F1 Semantic Scale]
        P2_3[Upgrade to WCAG 44px Touch Targets on Desktop Till]
    end

    PhaseB --> PhaseC --> PhaseD
```

### Detailed Remediation Task Register:

| Priority | Task ID | Domain | File Location | Detailed Remediation Action |
|:---:|:---:|---|---|---|
| **P0** | **UI-01** | Keyboard Shortcuts | `PosTerminal.tsx:1220-1280` | Align shortcut keydown listeners strictly with `AMB-DES-003`: Map F1 to `searchInput.focus()`, F2 to Barcode input, F3 to `handleHoldBill`, F4 to `setRetrieveModalOpen(true)`, F5 to cache refresh, F7 to Split tender, F8 to Complete sale, F9 to Salesperson, F12 to Help modal. |
| **P0** | **UI-02** | Barcode Ergonomics | `PosTerminal.tsx` & `TillWorkspace.tsx` | Port the global keyboard-wedge interceptor from `TillWorkspace.tsx:125-140` into `PosTerminal.tsx`. Add initial mount auto-focus to `searchInput`. Ensure scanner typing while blurred auto-routes to search input. |
| **P0** | **UI-03** | Offline Reliability | `PosTerminal.tsx:1069-1215` | Integrate `saveOfflineSale()` from `offlineDb.ts` into `completeSale()`'s network catch block. When offline, store the sale in IndexedDB and trigger `OfflineIndicatorPill` pending count rather than displaying a blocking error. |
| **P1** | **UI-04** | Accessibility (WCAG 4.1.2) | `ApplyOfferModal.tsx:150`, `MoreActionsModal.tsx:116`, `PosHelpModal.tsx:50`, `LineDiscountModal.tsx:114`, `SalesPersonModal.tsx:76` | Add `aria-label="Close dialog"` to all icon close buttons (`<X />`). |
| **P1** | **UI-05** | Modal Ergonomics | `PosHelpModal.tsx`, `MoreActionsModal.tsx`, `ApplyOfferModal.tsx` | Implement `Escape` key event listeners in all modals to dismiss dialogs. Wrap modals with focus trapping or adopt `@radix-ui/react-dialog`. |
| **P1** | **UI-06** | Mobile Responsiveness | `PosTerminal.tsx:1293-1855` | On viewports `< lg` (390px), extract the checkout panel into a sticky bottom preview bar (`[🛒 N Items · ₹Total | Checkout →]`) opening an accessible slide-up bottom sheet, preventing the 680px bottom-scroll penalty. |
| **P1** | **UI-07** | Non-Blocking Feedback | `RetrieveBillModal.tsx:87, 118` | Eliminate `window.confirm()` and `window.alert()`. Replace with inline Radix dialog confirmations and non-blocking toast notifications. |
| **P2** | **UI-08** | Touch Targets | `PosTerminal.tsx:2029-2049` | Enforce minimum 44×44px touch targets on counter monitors (`min-w-11 min-h-11`) for cart quantity stepper buttons (`+` / `-`) across all viewports. |
| **P2** | **UI-09** | Cart Semantics | `PosTerminal.tsx:1970-2050` | Refactor cart lines into semantic `<table>` with `<thead>` and `<tbody>`, or annotate with `role="table"`, `role="row"`, `role="cell"` for assistive tech screen readers. |
| **P2** | **UI-10** | Token Harmonization | `tailwind.config.ts` & `globals.css` | Consolidate token nomenclature. Add missing `brand-200` token. Standardize on F1 semantic variables (`--color-primary`, `--color-bg-app`). |
| **P2** | **UI-11** | Monolith Refactoring | `PosTerminal.tsx` | Decompose `PosTerminal.tsx` into modular domain components: `PosCatalogGrid`, `PosCartTable`, `PosPaymentPanel`, `PosQuickActions`, `PosHeader`. |
| **P3** | **UI-12** | Deprecate `/till` | `apps/web/src/app/(app)/till` | Consolidate terminal routing by deprecating `/till` and redirecting to the modernized, modular `/pos`. |

---

## 10. Verification Checklist for Upcoming Implementation Phases

- [ ] All 12 function keys (F1–F12) behave identically on real keyboards and match `AMB-DES-003`.
- [ ] Barcode scanner wedge input captures scans even if cashier previously clicked a catalogue tile or empty whitespace.
- [ ] Tab and Shift+Tab key presses are strictly trapped within active modal dialogs.
- [ ] Pressing `Escape` reliably dismisses any open modal dialog.
- [ ] All icon-only buttons pass `axe-core` accessibility checks with non-empty accessible names.
- [ ] Viewport testing at 390×844 confirms checkout actions and cart totals are accessible without scrolling past 36 products.
- [ ] Disconnecting network interface and completing a Cash sale queues transaction into IndexedDB with `OfflineIndicatorPill` sync count incrementing.
- [ ] Cart stepper buttons (`+`/`-`) measure ≥ 44×44 CSS pixels on 1080p touch screens.
- [ ] `PosTerminal.tsx` line count reduced from 3,689 LOC to < 400 LOC through component decomposition.
