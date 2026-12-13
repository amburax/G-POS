# AMBURAX G-POS — Dukan Mode & V2 Merge Plan (`dev`)

**Date:** 2026-12-13  
**Source Audited:** `D:\PERSONAL-PROJECTS\G-POS` (`main` @ `6c3f627`, Nov 24–27, 2026 uncommitted/untracked V2 + Dukan Mode work)  
**Target Repository:** `D:\amburax-projects\AMBURAX-PULSE\G-POS` (`dev` branch)  

---

## 1. Forensic Findings Summary

`D:\PERSONAL-PROJECTS\G-POS` branched from `main` (`6c3f627`, 2026-10-09) and implemented V2/Dukan Mode features between Nov 24 and Nov 27, 2026. Meanwhile, `D:\amburax-projects\AMBURAX-PULSE\G-POS` progressed much further through Phases 17–19 and Phase C–C.5 (full transactional Returns, Exchanges, Cash Register/Day Close, Held Bills, Multi-MRP collision pricing, Loyalty, Keyboard shortcuts `usePosKeyboard.ts`, 44px touch targets `QuickCashCalculator.tsx`, `CartMobileDrawer.tsx`, `CONC-COMP-01`, `INT-POLICY-01` Option 2, `SEC-PRIV-01`, `SEC-ENV-01`, `FIN-EXCH-01/02`, `FIN-RET-CONC-01`, `OUTBOX-OPS-01`).

A blind file copy would overwrite critical financial/security/UI fixes and break Prisma migrations. Therefore, this merge takes a **selective, architecture-safe port**: bringing over every genuine Dukan Mode & V2 capability adapted cleanly to Canonical's DB, APIs, and C.4/C.5 invariants, while explicitly rejecting mock/stub fallbacks and conflicting schema/secret files.

---

## 2. Merge Disposition Matrix

### A. Port & Adapt Immediately onto `dev` (Zero DB Migration Conflict, 100% Phase C.4/C.5 Safe)

| Source Feature (`PERSONAL-PROJECTS/G-POS`) | Canonical Target (`AMBURAX-PULSE/G-POS`) | Adaptation & Safety Notes |
|---|---|---|
| `posI18n.ts` (`en` / `hi`) | `apps/web/src/app/(app)/pos/posI18n.ts` | Keep full EN/HI Dukan dictionary; extend keys smoothly for matrix, alteration, hang-tags, UPI QR, Chillar Saver, and till drawer status. |
| `posSound.ts` toggleable Web Audio feedback | `apps/web/src/client/pos/posSound.ts` | Preserve Canonical's `playPosBeep("scan"\|"success"\|"warning"\|"drawer")` signature AND add `isSoundEnabled`, `setSoundEnabled`, `playScanBeep`, `playSuccessChime`, `playWarningTone`. `playPosBeep` respects `isSoundEnabled()`. |
| `cashChangeAssistant.ts` Chillar Saver | `apps/web/src/lib/cashChangeAssistant.ts` + `apps/web/src/client/pos/QuickCashCalculator.tsx` | Integrate Chillar Saver smart tender suggestions into `QuickCashCalculator.tsx` with `min-h-11` (44px) buttons so `tapTargets.test.ts` remains green; support `lang?: PosLanguage`. |
| `searchNormalize.ts` (`extractSearchTokens`) | `apps/web/src/lib/searchNormalize.ts` + `apps/web/src/server/sales/catalog.ts` | Wire `extractSearchTokens` into `searchCatalogPage()` while keeping Canonical's `isActive: true`, `isDraft: false`, category/brand/size/colour/price filters, pagination, and `(tenantId, barcode)` short-circuit. |
| `GarmentMatrixModal.tsx` (Size × Colour touch grid) | `apps/web/src/app/(app)/pos/GarmentMatrixModal.tsx` | **Strip hardcoded `APPAREL_CATALOG` mock.** Populate live styles and Size × Colour matrix from `/api/v1/catalog/search` + `/api/v1/catalog/facets` so every tapped cell adds a real DB `variantId` with live stock and tax slab rules. |
| `AlterationModal.tsx` + `escposBuilder.ts` | `apps/web/src/app/(app)/pos/AlterationModal.tsx` + `apps/web/src/lib/hardware/escposBuilder.ts` | Support bilingual EN/HI UI, attach alteration instructions per cart line, generate 2-part Tailor Job Card / Claim Token printable slip + ESC/POS byte buffer, and sync concise alteration instructions into `billNote` for sale persistence. |
| `UpiQrModal.tsx` | `apps/web/src/app/(app)/pos/UpiQrModal.tsx` | **Replace decorative SVG squares & hardcoded VPA** with scannable QR matrix + editable store UPI VPA (`localStorage` persisted, clean empty/default prompt if unset) + deep-link copy + "Switch to UPI / Complete" action. |
| `BarcodeTagModal.tsx` + `tsplHangTagBuilder.ts` | `apps/web/src/app/(app)/pos/BarcodeTagModal.tsx` + `apps/web/src/lib/hardware/tsplHangTagBuilder.ts` | Real cart/catalog variant hang-tag (75×50mm) and sticker (50×25mm) print preview + downloadable `.prn` TSPL/ZPL raw label file + `window.print()`. |
| `TillShiftModal.tsx` (in-POS Till indicator & quick float setup) | `apps/web/src/app/(app)/pos/TillShiftModal.tsx` | **Strip `offline_shift_` fake fallback & bypass close.** Wire to Canonical `/api/v1/pos/devices`, `GET/POST /api/v1/pos/sessions`, and `POST /api/v1/pos/sessions/[id]/opening-cash`. Closing/reconciliation links to Canonical `/cash/[id]` so drawer controls (`FIN-CASH`) are never bypassed. Include WhatsApp summary formatter. |
| `cfdBroadcast.ts` | `apps/web/src/lib/cfdBroadcast.ts` | Port clean `BroadcastChannel` emitter and emit cart/total/completion state updates from `PosTerminal.tsx`. |
| `heldBillQueries.ts` + `/sales/drafts` + `DraftsRegisterClient.tsx` | `apps/web/src/server/sales/heldBillQueries.ts` + `apps/web/src/app/(app)/sales/drafts/*` | 100% compatible with Canonical `HeldBill` schema; replace `@/components/ui/icons` with `lucide-react`; consume `amburax_pos_resumed_cart` inside Canonical `PosTerminal.tsx` seamlessly. |
| `returnQueries.ts` list + `/sales/returns` | `apps/web/src/server/sales/returnQueries.ts` + `apps/web/src/app/(app)/sales/returns/page.tsx` | Keep Canonical `getReturnedQuantities` & `getReturnDetail`; append `getReturnsList` and add `/sales/returns` register page using `lucide-react`. |
| `exchangeQueries.ts` + `/sales/exchanges` + `/sales/[id]/exchanges/[exchangeId]` | `apps/web/src/server/sales/exchangeQueries.ts` + `apps/web/src/app/(app)/sales/exchanges/page.tsx` + `apps/web/src/app/(app)/sales/[id]/exchanges/[exchangeId]/page.tsx` | 100% compatible with Canonical `SaleReturn.amburaxExchangeId` and `SaleItem`; use `lucide-react`; add link/tab navigation in `SalesWorkspace.tsx`. |
| `SalesWorkspace.tsx` tabs | `apps/web/src/app/(app)/sales/_components/SalesWorkspace.tsx` | Enable live navigation tabs for **Returns** (`/sales/returns`), **Exchanges** (`/sales/exchanges`), and **Drafts** (`/sales/drafts`). |
| `PosTerminal.tsx` Dukan Mode integration | `apps/web/src/app/(app)/pos/PosTerminal.tsx` + `CartMobileDrawer.tsx` | Add `🇮🇳 हिंदी / English` switcher + Sound toggle + Till badge + Matrix button/tab + Quick QR / Tag / Alteration triggers cleanly while keeping `usePosKeyboard.ts`, 44px tap targets, `QuickCashCalculator.tsx`, and all Phase C.4 checkout rules intact. |

### B. Explicitly Excluded / Deferred (Do NOT Merge Unsafely onto `dev`)

1. **`20261125120000_v2_enterprise_pos_tables` & `20261126120000_postgresql_rls_dual_role` + `prisma-rls.ts`**: Written against pre-Phase-17 schema (`6c3f627`), overlaps Canonical models (`PosSession`, `CashMovement`, `HeldBill`, `SaleReturn`, `KhataPayment`), and enables `FORCE ROW LEVEL SECURITY` expecting `gpos_app_user`. Requires dedicated schema reconciliation & dual-role DB rollout.
2. **`ReturnExchangeModal.tsx`**: Uses hardcoded `SAMPLE_BILLS` (`BILL-2026-0042`); superseded by Canonical's transactional `/sales/[id]/return` & `/sales/[id]/exchange` (`FIN-EXCH-01/02`, `FIN-RET-CONC-01`).
3. **`EndlessAisleModal.tsx` & `/api/v1/inventory/endless-aisle`**: Uses hardcoded `MOCK_BRANCHES` + `prisma-rls`. Deferred until wired to real multi-store `StockLevel` queries without `prisma-rls`.
4. **`OfferDiscountModal.tsx`**: Hardcoded `FESTIVE10`/`FIRST20` coupons; superseded by Canonical's `ApplyOfferModal.tsx` & `promotionEngine.ts`.
5. **`CustomerSizeMemoryModal.tsx`**: Contains hardcoded `DEFAULT_PROFILE` ("Gold VIP Member") with no DB persistence endpoint; deferred cleanly.
6. **`/api/v1/webhooks/upi/route.ts`**: Contains hardcoded fallback secret `"gpos_test_upi_webhook_secret_hmac_2026"` & `NODE_ENV !== "test"` bypass conflicting with `SEC-ENV-01`.
7. **`packages/lan-edge-hub` + `LanHubPairingModal` + `/api/v1/sync/*`**: Standalone LAN edge SQLite/WebSocket server needing separate workspace deployment & native `better-sqlite3` build; Canonical keeps built-in browser offline IndexedDB queue (`offlineDb.ts`, `OfflineIndicatorPill.tsx`).

---

## 3. Execution Steps & Verification Gates

1. Port pure utilities & query services (`posI18n.ts`, `posSound.ts`, `cashChangeAssistant.ts`, `searchNormalize.ts`, `cfdBroadcast.ts`, `escposBuilder.ts`, `tsplHangTagBuilder.ts`, `heldBillQueries.ts`, `returnQueries.ts`, `exchangeQueries.ts`) + `catalog.ts` token search.
2. Port & adapt sales registers (`/sales/drafts`, `/sales/returns`, `/sales/exchanges`, `/sales/[id]/exchanges/[exchangeId]`) and enable `SalesWorkspace.tsx` links.
3. Port & wire Dukan Mode components (`GarmentMatrixModal`, `AlterationModal`, `UpiQrModal`, `BarcodeTagModal`, `TillShiftModal`, `QuickCashCalculator` Chillar Saver, `CartMobileDrawer` bilingual labels, `PosTerminal.tsx` toggles & `usePosKeyboard` integration).
4. Add unit/DOM tests covering `posI18n`, `cashChangeAssistant`, `searchNormalize`, `escposBuilder`, `tsplHangTagBuilder`, `heldBillQueries`, `returnQueries`, `exchangeQueries`, `QuickCashCalculator` Chillar Saver, and Dukan Mode walkthrough in `PosTerminal`.
5. Run `npx tsc --noEmit` (must be `0` errors) and full `npx vitest run` (must be `100%` passing, including `tapTargets.test.ts`), then verify live routes (`/pos` EN & हिंदी, `/sales/drafts`, `/sales/returns`, `/sales/exchanges`) in the browser.
6. Commit & push explicitly staged files to `origin/dev` and deliver final governance report (`qa-assessment/PHASE-D-DUKAN-V2-MERGE-REPORT.md`).
