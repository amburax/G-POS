# Tablet POS App (Later) — Field Notes from Web Audit

> Notes only — observed at `1280x800` landscape and `1366x768` counter PC across the shop-owner audit on `audit/shop-owner-2027-01`. No code, packages, or UI work started here.

---

## 1. Keep Web-Only (Do Not Put on Counter Tablet)

Heavy configuration, multi-step back-office maintenance, compliance logs, and bulk master-data screens do not belong on a counter tablet used in front of waiting customers:

- **Bulk Data Import & Export** (`/settings/import`, `/settings/export`): CSV column mapping, batch error files, and bulk downloads require desktop file management.
- **Security & Governance Sub-pages** (`/settings/security`, `/settings/security/permissions`, `/settings/security/sessions`, `/settings/security/audit`, `/settings/security/data`, `/settings/security/advanced`): Role permission matrices, session revocation, audit trails, and advanced security policies belong to owner/admin setup only.
- **GST Bulk Classification & Statutory Setup** (`/products/gst`, `/settings/company`): Multi-select GST rate/HSN updates and GSTIN/company legal mapping require careful desktop verification with the shop's CA.
- **Purchase Orders & Supplier Master Admin** (`/purchases/orders`, `/purchases/orders/new`, `/purchases`, `/suppliers`): Multi-line GST cost entry, input-tax review, and vendor GSTIN setup fit a back-office keyboard, not a billing counter.
- **Inter-Store Stock Transfers & Location Setup** (`/inventory/transfers*`, `/inventory/locations`, `/inventory/aging`, `/inventory/replenishment`, `/inventory/reservations`): Analytical stock buckets, aging tables, and transfer dispatching/challan printing are back-office stockroom work.
- **5-Step Product Creation Wizard** (`/products/new`): Size-group selection, multi-colour swatch grids, variant price tables, and opening stock across stores are too form-heavy for a tablet counter (tablet can inspect prices/barcodes, not author full matrix catalogues).
- **Executive & Operations Overviews + AI Copilot** (`/dashboard/executive`, `/operations`, `/ai`, `/reports`): Multi-chart analytics, multi-store tables (`/stores`), and AI briefing prompts are owner-review workflows, not counter tasks.
- **Flipkart Channel Setup & Mapping** (`/commerce`): Seller App ID/Secret entry, listing FSN mapping, and sync audit logs are periodic back-office configuration.
- **B2B / Wholesale Pipeline & Orders** (`/b2b`, `/b2b/orders*`): Quotations and wholesale order workflows are separate desk-sales tools.
- **Staff HR, Shifts, Attendance & Leave Setup** (`/staff*`): Inviting staff, setting store memberships, shifts, and leave tracking are manager back-office tasks.
- **Initial Onboarding & System Diagnostics** (`/onboarding/*`, `/settings/system-health`): One-time store/business onboarding and health diagnostics stay on web setup.

---

## 2. Simplify for the Tablet

These counter and daily shopkeeper workflows ARE needed on a counter tablet, stripped down to fast tap-and-scan steps:

- **Unified Counter Billing (`/pos` + `/till` merged into ONE screen):**
  - *Keep:* Camera + USB/Bluetooth barcode scan bar always focused, category chips + Top Quick-Add grid, live cart with qty steppers and quick line-discount chips (`₹50`, `₹100`, `10%`, `20%`), Walk-in/Attach customer pill, `Cash` / `UPI` / `Card` / `Split` / `Udhar`, quick cash denomination chips, Hold/Resume (`/sales/drafts`), clear `Pay ₹...` confirmation.
  - *Drop:* Separate duplicate billing vs till route split, multi-step shift wizard chrome overlapping billing, secondary action clutter (`Size Matrix`, `Alteration`, `Sales Person`, `More Actions` consolidated into one compact `More` sheet), left 238 px persistent navigation sidebar during active billing.
- **Khata (Udhar) Collection (`/khata/collect`, `/khata/collect/[customerId]`):**
  - *Keep:* Customer name/phone search, clear total due amount (scoped cleanly to eligible company), payment amount input (default full due + custom partial), Cash/UPI/Card selector, `Record Collection` action.
  - *Drop:* 6-month trend breakdowns, segmented donut charts, multi-column history tables before collection.
- **Fast Returns & Exchanges (`/sales/[id]/return`, `/sales/[id]/exchange`):**
  - *Keep:* Search/scan bill number or pick from Today's Bills (`/sales`), item checkbox + quantity stepper, net refund or difference-due display (`₹0.00` exact swaps, net cash/UPI difference), clear one-tap Credit Note print/share.
  - *Drop:* Full multi-filter archive table clutter and raw audit metadata.
- **Counter Shift Open & Cash Count (`/till` & `/cash`):**
  - *Keep:* Terminal auto-resume on device, single-number opening float entry, closing cash count with quick note-denomination counter, clear Expected Cash vs Counted Cash variance, Manager PIN override when queued offline bills remain or difference exists.
  - *Drop:* Detailed multi-day day-close register archive (keep only current shift + today summary on tablet).
- **Quick Stock Check & Count (`/inventory`, `/inventory/stock-take`):**
  - *Keep:* Scan any item to see live available qty across sizes/colours at this store and optionally adjust/count on floor.
  - *Drop:* The 14-tab inventory header strip, multi-store valuation cards, and movement ledger filters.

---

## 3. Add or Adapt Specifically for Tablet Hardware & Ergonomics

Observed directly while running `/pos`, `/till`, and `/khata/collect` at `1280x800` landscape:

- **48 px+ Touch Targets Everywhere:** On `/pos` at `1280x800`, **27 of 30** visible buttons measured below `48 px` height (and **8** below `44 px`, including category chips, filter selects, and wrapped bottom bar buttons); on `/till`, **4 of 5** buttons measured below `48 px`. Every tappable product tile, payment mode, qty stepper, and confirm control on tablet must enforce at least `48 x 48 px`.
- **Thumb-Reachable Primary Pay Button:** Keep the primary charge action (`Complete Sale` / `Collect Payment`) pinned in the bottom-right corner at `>= 56 px` height with instant green/primary state feedback and double-tap protection.
- **Native Camera Barcode Scanning:** The web `/pos` bar relies on USB/keyboard wedge scanners (`F1`) plus a small icon modal (`CameraBarcodeScannerModal`). Tablet should use native AVFoundation/CameraX continuous barcode scanning when no external Bluetooth scanner is paired, without repeated browser camera permission dialogs.
- **Bluetooth / Network ESC/POS Thermal Printing & Cash Drawer Kick:** Web relies on `window.print()` (80 mm thermal CSS + browser print preview), which previously leaked the mobile cart drawer until `print:hidden` was fixed (`1eab0df`) and cannot pulse an RJ11 cash drawer directly from mobile browsers. Tablet needs native ESC/POS over Bluetooth/LAN for 80 mm receipts, credit notes (`/sales/[id]/returns/[returnId]`), and drawer kick (`PrinterTestBench` equivalent in native settings).
- **Dynamic UPI QR on Customer View:** Web UPI payment records the mode and optional reference string without showing a live scannable UPI QR locked to the exact net bill paise. Showing an amount-locked UPI QR (`upi://pay?...&am=...`) on screen (or rotated toward the buyer) prevents mistyped UPI amounts at busy counters.
- **Offline-First Using Existing Idempotent Queue Contract:** Web `/pos` and `/till` already queue offline bills cleanly with `clientSaleId` via `offlineDb.ts`, while `QueuedBillsDialog` (`OfflineSlip.tsx`) clipped at the top of `768 px` screens before Commit `e998399`. Tablet should mirror the exact idempotent replay + `price_mismatch` Manager PIN override (`409`) flow over persistent local storage (SQLite) so Wi-Fi dropouts never halt billing.
- **Dedicated Landscape Split View Without Fixed Web Sidebar:** At `1280x800`, the fixed `238 px` desktop `AppSidebar` squeezes `/pos` (`32-tablet-pos-1280x800.png`), leaving only `~1040 px` split between product grid, cart, and a 2-row wrapped footer (`Hold Bill`, `Retrieve Bill`, `New Customer`, `Apply Offer`, `Sales Person`, `More Actions`). Collapsing navigation into a top-left menu button frees the full `1280 px` width for a crisp 60% catalogue / 40% cart-and-pay split.
- **Built-in Tactile Numeric Keypad:** Typing cash tendered or opening float opens OS virtual keyboards on Android/iOS that obscure the cart and totals. Provide an inline numeric pad (`1-9`, `0`, `.`, backspace, plus `Exact`, `₹100`, `₹200`, `₹500`, `₹2,000` chips) inside the payment sheet.
- **Staff Quick-Switch by PIN:** Full email/password + 6-digit MFA sign-in (`manager.mfa`) is impractical when 2–3 cashiers share one counter tablet. Support fast 4-to-6-digit staff PIN switching on top of an already-paired store device while keeping server-issued manager PIN verification for refunds, discounts, and un-synced shift closes.
- **Native OS Share Sheet for WhatsApp Bills:** Replace the browser `wa.me` new-tab popup (`WhatsAppReceiptButton`) with native OS Share / WhatsApp share sheet with formatted Indian bill text or thermal-width PDF summary.
- **Shift Battery, Screen Wake-Lock & Idle PIN Lock:** A counter shift lasts 8–12 hours. Keep screen wake-lock optional while charging/on active shift, warn on low battery before shift close, and lock only behind the quick Staff PIN overlay (without destroying an open till shift or queued offline bills).

---

## 4. Per-Screen `1280x800` Measurements & Adaptation Notes

| Route | Observed at `1280x800` (`overflowX`, controls, layout) | Tablet Version Changes Needed |
|---|---|---|
| `/pos` | `overflowX: 0`; **30 buttons (`27 < 48px`, `8 < 44px`)**; fixed 238 px sidebar squeezes footer actions (`Size Matrix`, `Hold Bill`, etc.) into 2 wrapped rows (`32-tablet-pos-1280x800.png`). | Hide sidebar behind corner drawer; enlarge product cards & action chips to ≥48 px; move secondary buttons into `More` sheet; merge `/till` into single counter view; add inline numpad + UPI QR modal. |
| `/till` | `overflowX: 0`; **5 buttons (`4 < 48px`, `0 < 44px`)**; step-based open-shift wizard + F2/F4/F9 desktop shortcut hints (`33-tablet-till-1280x800.png`). | Replace F-key hints with tap affordances; auto-open shift if terminal has active shift, or big keypad for opening float; combine with `/pos` grid. |
| `/sales/drafts` | Clean card list; action links sized for mouse (`< 48px` rows). | Large Resume/Discard swipe or tap buttons inside a slide-over drawer from POS rather than leaving the counter screen. |
| `/khata` & `/khata/collect` | `overflowX: 0`; empty-state renders cleanly (`34-tablet-khata-collect-1280x800.png`); `/khata` KPI strip + two side-by-side cards sit above customer table. | Keep only customer search + balance + amount numpad + method selector on `/khata/collect`; move `/khata` analytics charts to web-only. |
| `/customers` & `/customers/[id]` | 9-column table (`table-fixed`) beside right drawer tightens names when unadjusted; action links `< 48px`. | Tablet needs fast Search + Quick Add Customer modal (`Name` + `Phone`) and Customer Card drawer showing purchases + Udhar balance, dropping the 9-column CRM table. |
| `/sales`, `/sales/[id]`, `/return`, `/exchange` | 8-column sales table beside detail panel works on desktop, crowded on tablet if sidebar stays open; return/exchange forms clear once fixed (`e2d8f0a`). | Collapsible bill-lookup sheet + big item +/- qty steppers for returns/exchanges + one-tap thermal Credit Note print. |
| `/cash`, `/cash/day-close` | `/cash` drawer summary + float/drop inputs + closing count; `/cash/day-close` is summary report. | Tablet gets quick Open/Count/Cash-In-Out drawer numpad; keep historical `/cash/day-close` multi-date register on web/tablet owner summary only. |
| `/dashboard`, `/reports` | Rich KPI cards + chart + payment mix + bottom 4-card grid pushes content vertical; `/reports` has filter forms & wide tables. | Tablet shows compact compact-mode Store Snapshot (Today Sales, Bills, Cash vs UPI, Open Shift); keep full `/reports` tables web-only. |
| `/auth/login`, `/select-store` | `MarketingPanel` clean at `1280x720+` (`fe4522f`); split marketing layout unnecessary on counter kiosk once device paired. | Device-first terminal PIN entry screen after initial owner login/pairing. |

---

## 5. Open Questions for the Owner

1. **Single counter billing screen:** Should the tablet merge `/till` (barcode-first counter) and `/pos` (visual card catalogue + hold bill) into one unified counter workspace with a compact Barcode/Grid toggle?
2. **Shared-device Staff PINs:** On a shared counter tablet, should cashiers switch using individual 4–6 digit PINs for bill attribution while sharing one paired terminal shift, or should switching cashier automatically require closing/handing over the cash shift?
3. **Dynamic UPI QR:** Do target shops accept customer UPI scans off a counter-facing tablet screen / secondary QR display, or keep static counter standees and mark UPI paid manually?
4. **Target thermal printer & scanner hardware:** Which specific Bluetooth/LAN 80 mm printer protocols (standard ESC/POS via SPP/TCP?) and Bluetooth/USB HID scanners need Day-1 compatibility?
5. **Stock receiving on tablet:** Should shopkeepers be able to run quick Floor Stock Take & Stock Receive on the tablet (using the tablet camera as scanner), or strictly keep all stock intake (`/inventory/receipts/new`, `/purchases/new`) on web?
