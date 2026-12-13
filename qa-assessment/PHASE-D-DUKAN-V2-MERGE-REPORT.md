# AMBURAX G-POS — Phase D Dukan Mode & V2 Selective Merge Report (`dev`)

**Date:** 2026-12-13  
**Authoritative Target Repository:** `D:/amburax-projects/AMBURAX-PULSE/G-POS`  
**Target Branch:** `dev` (merged on top of `935ed4f`, preserving `bf808c9` Phase C/C.4/C.5 remediation & Easy-UI hardening)  
**Source Audited:** `D:/PERSONAL-PROJECTS/G-POS` (branched from `main` @ `6c3f627`, containing uncommitted/untracked Nov 24–27, 2026 Dukan Mode & V2 features)  
**Merge Plan Reference:** [docs/plans/2026-12-13-dukan-v2-merge-plan.md](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/docs/plans/2026-12-13-dukan-v2-merge-plan.md)

---

## 1. Executive Summary

A forensic comparison established that `D:/amburax-projects/AMBURAX-PULSE/G-POS` (`dev`) already contained complete transactional workflows added after `6c3f627` — including returns, exchanges, cash register & day-close sessions, promotions engine, held bills, Multi-MRP collision handling, `usePosKeyboard.ts`, 44px mobile touch targets (`tapTargets.test.ts`), and all Phase C.4/C.5 financial, concurrency, privacy, and security fixes (`CAP01-CHK-01`, `CONC-COMP-01`, `INT-POLICY-01` Option 2, `SEC-PRIV-01`, `SEC-ENV-01`, `AMB-SEC-02/03`, `FIN-EXCH-01/02`, `FIN-RET-CONC-01`, `FIN-VOID-CONC-01`, `OUTBOX-OPS-01`).

Meanwhile, `D:/PERSONAL-PROJECTS/G-POS` contained shop-floor ("Dukan Mode") ergonomics, bilingual Hindi/English POS localization, toggleable Web Audio soundbox feedback, hardware ESC/POS + TSPL/ZPL label builders, Chillar Saver smart tender math, live CFD BroadcastChannel helpers, apparel alteration & size-matrix modals, UPI QR helper, and sales register views (`/sales/drafts`, `/sales/returns`, `/sales/exchanges`, `/sales/[id]/exchanges/[exchangeId]`) — alongside unsafe prototype stubs, hardcoded secrets, conflicting pre-Phase-17 SQL migrations/RLS helpers, and a standalone LAN Edge Hub package.

Rather than overwriting `dev`, every genuine, architecture-safe Dukan Mode and V2 feature was selectively ported and adapted to Canonical's real database APIs and security/UI invariants, while all conflicting schemas, mock catalogs/bills/branches, hardcoded secrets, and drawer-bypass shortcuts were explicitly excluded.

---

## 2. Exact Files Merged & Adapted on `dev`

### A. Pure Utilities, Search, Hardware Builders & Query Services

1. [searchNormalize.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/lib/searchNormalize.ts) (New) — Exports `extractSearchTokens` for multi-token product/SKU/size/colour matching.
2. [catalog.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/catalog.ts) (Modified) — Wired `extractSearchTokens` into `searchCatalogPage()` while preserving `isActive: true`, `isDraft: false`, category/brand/size/colour/price filters, pagination, and exact-barcode lookup.
3. [cashChangeAssistant.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/lib/cashChangeAssistant.ts) (New) — Exports `computeChillarSaverSuggestions` and `computeSmartTenders` for odd-rupee change optimization at cash checkout.
4. [escposBuilder.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/lib/hardware/escposBuilder.ts) (New) — Exports `EscPosBuffer`, `build80mmReceipt`, and `buildTwoPartTailorSlip` for ESC/POS 80mm thermal receipts and 2-part tailor slips.
5. [tsplHangTagBuilder.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/lib/hardware/tsplHangTagBuilder.ts) (New) — Exports `TsplBuilder`, `ZplBuilder`, `buildTspl75x50HangTag`, `buildTspl50x25Sticker`, and `buildZpl75x50HangTag`.
6. [cfdBroadcast.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/lib/cfdBroadcast.ts) (New) — Exports `broadcastCfdEvent` and `subscribeCfdEvents` via `BroadcastChannel("amburax_cfd_sync")`.
7. [posSound.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/client/pos/posSound.ts) (Modified) — Preserved Canonical's `playPosBeep` API and added `isSoundEnabled`, `setSoundEnabled`, `playScanBeep`, `playSuccessChime`, and `playWarningTone`.
8. [posI18n.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/pos/posI18n.ts) (New) — Complete English / Hindi (`en` / `hi`) dictionary (`POS_TRANSLATIONS`) for POS tabs, billing, payments, Quick Cash, Dukan modals, and actions.
9. [heldBillQueries.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/heldBillQueries.ts) (New) — Exports `getDraftsList` backed by Canonical's `HeldBill` schema, classifying `ACTIVE`, `RESUMED`, and `EXPIRED` held bills.
10. [returnQueries.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/returnQueries.ts) (Modified) — Preserved `getReturnedQuantities` and `getReturnDetail`; added `getReturnsList` for the Returns ledger page.
11. [exchangeQueries.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/server/sales/exchangeQueries.ts) (New) — Exports `getExchangeDetail` and `getExchangesList` paired via `SaleReturn.amburaxExchangeId` and replacement `SaleItem` records.

### B. Sales Registers & Navigation

12. [SalesWorkspace.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/sales/_components/SalesWorkspace.tsx) (Modified) — Enabled **Drafts** (`/sales/drafts`), **Returns** (`/sales/returns`), and **Exchanges** (`/sales/exchanges`) live navigation links in the transaction status tablist.
13. [drafts/page.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/sales/drafts/page.tsx) & [DraftsRegisterClient.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/sales/drafts/DraftsRegisterClient.tsx) (New) — Held/draft bills register writing `amburax_pos_resumed_cart` into `sessionStorage` for seamless `/pos` resume; uses `lucide-react`.
14. [returns/page.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/sales/returns/page.tsx) (New) — Store-scoped Returns register page using `lucide-react`.
15. [exchanges/page.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/sales/exchanges/page.tsx) (New) — Paired merchandise exchanges register page using `lucide-react`.
16. [exchanges/[exchangeId]/page.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/sales/[id]/exchanges/[exchangeId]/page.tsx) (New) — Per-exchange reconciliation detail route using `lucide-react`.

### C. Dukan Mode POS UI Components (Real Data & Canonical Controls)

17. [GarmentMatrixModal.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/pos/GarmentMatrixModal.tsx) (New) — Interactive 2D Size × Colour touch grid populated strictly from `/api/v1/catalog/search` and `/api/v1/catalog/facets` (`buildStyleGroups`), zero mock `APPAREL_CATALOG`.
18. [AlterationModal.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/pos/AlterationModal.tsx) (New) — Garment alteration/tailoring modal with 2-part job card/claim token preview, ESC/POS `.bin` export, and bill note synchronization.
19. [UpiQrModal.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/pos/UpiQrModal.tsx) (New) — Real scannable `DigitalReceiptQr` paired with editable `localStorage`-backed store UPI VPA (`amburax_store_upi_vpa`) and `upi://pay` link (zero decorative fake SVG blocks).
20. [BarcodeTagModal.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/pos/BarcodeTagModal.tsx) (New) — Hang-tag (75×50mm) and sticker (50×25mm) print preview + downloadable TSPL/ZPL `.prn` output.
21. [TillShiftModal.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/pos/TillShiftModal.tsx) (New) — Real server POS shift modal wired to `/api/v1/pos/devices`, `/api/v1/pos/sessions`, and `/api/v1/pos/sessions/[id]/opening-cash`; closing links to `/cash/[id]` so drawer controls remain intact (zero `offline_shift_` bypass).
22. [QuickCashCalculator.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/client/pos/QuickCashCalculator.tsx) (Modified) — Added `lang?: PosLanguage` bilingual labels and Chillar Saver smart tender chips with `min-h-11` (44px) touch targets while preserving all existing cash calculator APIs and DOM labels.
23. [CartMobileDrawer.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/client/pos/CartMobileDrawer.tsx) (Modified) — Added `lang?: PosLanguage` bilingual drawer labels.
24. [PosTerminal.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/app/(app)/pos/PosTerminal.tsx) (Modified) — Integrated `dukan-lang-toggle` (`🇮🇳 हिंदी` / `English`, `localStorage`), `dukan-sound-toggle`, `TillShiftModal`, `GarmentMatrixModal`, `AlterationModal`, `UpiQrModal`, `BarcodeTagModal`, `amburax_pos_resumed_cart` consumption, CFD broadcast events, and bilingual POS chrome while preserving 3 `whitespace-nowrap` tabs in `role="tablist"`, `<OfflineIndicatorPill />` outside `tablist`, `usePosKeyboard.ts` hotkeys, and responsive header wrapping (`flex-wrap` fix verified via Chromium bounding-box checks so Dukan controls never clip under `<aside>`).

### D. Automated Tests & Merge Governance Artifacts

25. [dukanUtilitiesAndQueries.test.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/test/dukanUtilitiesAndQueries.test.ts) (New) — Unit tests for `searchNormalize`, `cashChangeAssistant`, `escposBuilder`, `tsplHangTagBuilder`, `heldBillQueries`, `returnQueries`, and `exchangeQueries`.
26. [dukanModeWalkthrough.test.tsx](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/src/test/dukanModeWalkthrough.test.tsx) (New) — DOM walkthrough tests covering QuickCash Chillar Saver EN/HI, Garment Matrix real grouping & variant pick, Alteration 2-part slip, UpiQrModal VPA + QR, BarcodeTagModal format switching, and TillShiftModal server session creation.
27. [dukan-v2.spec.ts](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/apps/web/e2e/dukan-v2.spec.ts) (New) — Playwright E2E spec against live Next.js + PostgreSQL covering `/pos` Hindi/English toggle, header non-clipping bounds, sound toggle, modals, UPI QR, QuickCash, and `/sales`, `/sales/drafts`, `/sales/returns`, `/sales/exchanges`.
28. [docs/plans/2026-12-13-dukan-v2-merge-plan.md](file:///D:/amburax-projects/AMBURAX-PULSE/G-POS/docs/plans/2026-12-13-dukan-v2-merge-plan.md) (New)

---

## 3. Explicitly Excluded / Deferred Items (`D:/PERSONAL-PROJECTS/G-POS`)

The following items from `PERSONAL-PROJECTS/G-POS` were **NOT** merged onto `dev` to protect schema compatibility, financial controls, and security posture:

- **`20261125120000_v2_enterprise_pos_tables` & `20261126120000_postgresql_rls_dual_role` SQL migrations + `prisma-rls.ts`**: Conflict with post-`6c3f627` Canonical schema and enforce `gpos_app_user` RLS roles requiring dedicated DB migration planning.
- **`ReturnExchangeModal.tsx`**: Backed by hardcoded `SAMPLE_BILLS`; Canonical already has database-backed `/sales/[id]/return` & `/sales/[id]/exchange` (`FIN-EXCH-01/02`, `FIN-RET-CONC-01`).
- **`EndlessAisleModal.tsx` & `/api/v1/inventory/endless-aisle`**: Backed by `MOCK_BRANCHES` and `prisma-rls`; deferred until rebuilt against real multi-store `StockLevel` queries.
- **`OfferDiscountModal.tsx`**: Hardcoded coupons superseded by Canonical's `ApplyOfferModal.tsx` and `promotionEngine.ts`.
- **`CustomerSizeMemoryModal.tsx`**: Static profile stub (`DEFAULT_PROFILE`) with no persistence endpoint; deferred.
- **`/api/v1/webhooks/upi/route.ts`**: Contains hardcoded fallback webhook secret `"gpos_test_upi_webhook_secret_hmac_2026"`, conflicting with `SEC-ENV-01`.
- **`packages/lan-edge-hub` + `LanHubPairingModal` + `/api/v1/sync/*`**: Standalone SQLite/WebSocket server requiring separate workspace packaging (`better-sqlite3`); Canonical retains built-in IndexedDB offline sync (`offlineDb.ts`, `OfflineIndicatorPill.tsx`).

---

## 4. Verification Results (All Run After Final Edit)

| Check | Command Scope | Exact Result | Exit Code |
|---|---|---|---:|
| Scoped TypeScript Check | `tsc -p ...tsconfig.dukan-only.json --noEmit` (all 28 new/modified Dukan `.ts`/`.tsx`/`.spec.ts` files, 685–687 transitive files) | **0 TypeScript errors** (`91.64s` / `162.02s`) | `0` |
| Full Vitest Unit & DOM Suite | `npm run test` (`vitest run`, `apps/web`) | **163 / 163 test files passed**, **1,472 / 1,472 tests passed**, 0 failed, 0 skipped (`235.29s`) | `0` |
| Rendered Component Suite | `npx vitest run --config vitest.component.config.ts --maxWorkers=2` | **16 / 16 test files passed**, **179 / 179 tests passed**, 0 failed, 0 skipped (`216.95s`) | `0` |
| Live Browser E2E (Chromium) | `npx playwright test e2e/dukan-v2.spec.ts` vs `http://127.0.0.1:3001` & Docker PostgreSQL | **2 / 2 tests passed** (`0` console `pageerror`s, `0` HTTP `>= 500` responses; live screenshots verified visually) | `0` |

*Notes on scope:*
- Full monorepo `npm run typecheck` (`--noEmit`) was superseded during this session by the explicit 28-file scoped `tsconfig.dukan-only.json` check because Prisma's 9.4 MB generated `index.d.ts` caused whole-repo non-incremental `tsc` to run beyond 10 minutes on this host.
- Under default unrestricted parallel workers, `npm run test:component` initially hit one `findByRole` 1000ms contention timeout at `src/test-component/tillSession.test.tsx:199`; running standalone (`9/9` passed) and bounded (`--maxWorkers=2`, `16/16` files, `179/179` tests) both passed with `0` failures.
- Pre-existing Vitest PostgreSQL integration suites (`src/test-integration/`) and the remaining 22 historical Playwright specs were not re-run in this Phase D merge pass; only `e2e/dukan-v2.spec.ts` (2 tests) was run after our final edit (earlier `e2e/smoke.spec.ts` passed 3/3 before our header layout fix, while `e2e/routes.spec.ts` timed out on `auth.ts`'s 30s cold-dev `/select-store` compile check).
- Built-in IDE `webview_browser` IPC timed out on `about:blank` (`BLOCKED / WEBVIEW_BROWSER_SCRIPT_TIMEOUT`), so live UI inspection was performed directly using headless Chromium via Playwright against `http://127.0.0.1:3001`.

---

## 5. Preserved Release Blockers & Invariants

- **`CAP-02` (`Store.nextBillSeq`)**: Untouched.
- **Statutory GST logic & CA certification**: Untouched and still required before production launch.
- **`PERF-GAP-01` & Production Readiness**: Performance targets (`NFR-PERF-01`) and production deployment remain separate from this `dev` branch feature merge.
