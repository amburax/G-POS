# AMBURAX G-POS — PRE-CAP01 REPOSITORY PROTECTION AUDIT REPORT

**Date:** 2026-11-15T19:40:00+05:30  
**Role:** Senior Git/Release Engineer and Repository Recovery Specialist  
**Target Repository:** `D:/amburax-projects/AMBURAX-PULSE/G-POS` & `D:/amburax-projects/G-POS`  
**Target Branch:** `feature/garment-product-flow`  
**Status:** **AUDIT COMPLETE — BACKUP CREATED & VERIFIED (100% PARITY) — 0 REPO MUTATIONS**

---

## 1. Executive Summary & Dual-Checkout Topology

During this audit, an inspection of the environment identified two active repository checkouts on drive `D:`:
1. **Target Repository specified in prompt:** `D:/amburax-projects/AMBURAX-PULSE/G-POS`
   - **Origin:** `https://github.com/amburax/G-POS.git`
   - **Branch:** `feature/garment-product-flow`
   - **HEAD SHA:** `b03c2e84030aec7f5311b40b5433a6937eea84fe` (`fix(pos): extend interactive transaction timeout for remote database latency`)
   - **Upstream:** `origin/feature/garment-product-flow` (Up to date)
2. **Co-existing Active Checkout:** `D:/amburax-projects/G-POS`
   - **Origin:** `D:\backups\gpos-clean-2026-10-23.bundle`
   - **Branch:** `feature/garment-product-flow`
   - **HEAD SHA:** `f977feb4f07801faa3099ec5a9dc05aa981bf948` (`fix(commerce): verify flipkart orders via Shipments API, enforce FLIPKART_WEBHOOK_URL, and fix NaN date check`)
   - **Upstream:** `origin/feature/garment-product-flow` (Up to date)

To ensure **zero risk of data loss** and complete protection across both checkouts, **both repositories were fully baselined, preserved into external verified backups, and audited**.

---

## 2. Phase 1 — Baseline Capture

### A. Repository Baseline: `D:/amburax-projects/AMBURAX-PULSE/G-POS`
- **Repository Root:** `D:/amburax-projects/AMBURAX-PULSE/G-POS`
- **Current Branch:** `feature/garment-product-flow`
- **HEAD Commit SHA:** `b03c2e84030aec7f5311b40b5433a6937eea84fe`
- **Upstream Tracking:** `origin/feature/garment-product-flow`
- **Git Status (porcelain v2):**
  - Tracked Modified (1 file): `PROJECT-DOCUMENTATION/README.md`
  - Untracked Files/Dirs (2 items):
    - `PROJECT-DOCUMENTATION/03-Architecture/05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md`
    - `qa-assessment/` (`CAP-01-SALE-TRANSACTION-OPTIMIZATION.md`, `CAP-01-INDEPENDENT-DESIGN-REVIEW.md`)
- **Staged Changes:** None (`0` bytes)
- **Unstaged Changes:** `PROJECT-DOCUMENTATION/README.md` (+2 / -1)

### B. Repository Baseline: `D:/amburax-projects/G-POS`
- **Repository Root:** `D:/amburax-projects/G-POS`
- **Current Branch:** `feature/garment-product-flow`
- **HEAD Commit SHA:** `f977feb4f07801faa3099ec5a9dc05aa981bf948`
- **Upstream Tracking:** `origin/feature/garment-product-flow`
- **Git Status (porcelain v2):**
  - Tracked Modified (8 files):
    1. `apps/web/prisma/schema.prisma`
    2. `apps/web/src/app/api/v1/products/[id]/duplicate/route.ts`
    3. `apps/web/src/app/auth/login/LoginForm.tsx`
    4. `apps/web/src/server/db.ts`
    5. `apps/web/src/server/sales/exchangeService.ts`
    6. `apps/web/src/server/sales/returnService.ts`
    7. `apps/web/src/server/sales/saleCancelService.ts`
    8. `apps/web/src/server/sales/saleService.ts`
  - Untracked Files/Dirs (2 items):
    - `apps/web/.node_modules-ONHg3lMH/` (Yarn PnP/unplugged temporary build cache)
    - `qa-assessment/` (`CAP-01-SALE-TRANSACTION-OPTIMIZATION.md`, `CAP-01-INDEPENDENT-DESIGN-REVIEW.md`)
- **Staged Changes:** None (`0` bytes)
- **Unstaged Changes:** 8 files (+49 / -5)

---

## 3. Phase 2 — External Backup & Structure

The verified external backup has been isolated at:
`D:\AMBURAX-REPOSITORY-BACKUPS\G-POS\backup-20261115-193858`

### Backup Structure
```
D:\AMBURAX-REPOSITORY-BACKUPS\G-POS\backup-20261115-193858\
├── AMBURAX-PULSE-G-POS/
│   ├── git-status-porcelain-v2.txt
│   ├── metadata.json
│   ├── manifest.json
│   ├── patches/
│   │   ├── working-tree.patch
│   │   ├── unstaged.patch
│   │   └── staged.patch
│   └── files/
│       ├── PROJECT-DOCUMENTATION/
│       │   ├── README.md
│       │   └── 03-Architecture/05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md
│       └── qa-assessment/
│           ├── CAP-01-INDEPENDENT-DESIGN-REVIEW.md
│           └── CAP-01-SALE-TRANSACTION-OPTIMIZATION.md
└── G-POS/
    ├── git-status-porcelain-v2.txt
    ├── metadata.json
    ├── manifest.json
    ├── patches/
    │   ├── working-tree.patch
    │   ├── unstaged.patch
    │   └── staged.patch
    └── files/
        ├── apps/web/prisma/schema.prisma
        ├── apps/web/src/app/api/v1/products/[id]/duplicate/route.ts
        ├── apps/web/src/app/auth/login/LoginForm.tsx
        ├── apps/web/src/server/db.ts
        ├── apps/web/src/server/sales/exchangeService.ts
        ├── apps/web/src/server/sales/returnService.ts
        ├── apps/web/src/server/sales/saleCancelService.ts
        ├── apps/web/src/server/sales/saleService.ts
        └── qa-assessment/
            ├── CAP-01-INDEPENDENT-DESIGN-REVIEW.md
            └── CAP-01-SALE-TRANSACTION-OPTIMIZATION.md
```

---

## 4. Phase 3 — Integrity Verification

Each backed up file was checked using SHA-256 against its source file.

| Backup Target | Total Files | Verification Status | Hash Parity |
| :--- | :--- | :--- | :--- |
| **AMBURAX-PULSE-G-POS** | 4 files | **VERIFIED PASS** | **100% MATCH** |
| **G-POS** | 10 files | **VERIFIED PASS** | **100% MATCH** |

Zero files failed. Zero files skipped.

---

## 5. Phase 4 — Detailed Change Classification Table

### Tracked Modifications in `D:/amburax-projects/G-POS`

| # | File Path | Status | Diff Size | Functional Area & Inferred Purpose | Interaction with CAP-01 | Risk of Loss | Classification |
|---|---|---|---|---|---|---|:---:|
| 1 | `apps/web/prisma/schema.prisma` | Modified | +21 / -2 | Database Schema. Adds `directUrl` for Neon unpooled migration support, adds `TenantBarcodeSequence` model and `EAN8` enum, adds `failureCode` to OutboxEvent. | High. CAP-01 targets sale transactions which rely on Prisma models and connection pooling configurations. | CRITICAL | **Class C** (Needs integration review) |
| 2 | `apps/web/src/app/api/v1/products/[id]/duplicate/route.ts` | Modified | +1 / -1 | Product Management. Safe nullish coalescing (`baseUomId: sourceProduct.baseUomId ?? ""`) preventing runtime crashes during product duplication. | Low. Standalone catalog bugfix. | Medium | **Class B** (Ready for separate commit/review) |
| 3 | `apps/web/src/app/auth/login/LoginForm.tsx` | Modified | +1 / -1 | Authentication UI. Adds `suppressHydrationWarning` on `<form>` to prevent React hydration mismatch errors. | None. Pure frontend client fix. | Low | **Class B** (Ready for separate commit/review) |
| 4 | `apps/web/src/server/db.ts` | Modified | +18 / -1 | Database Infrastructure. Wraps `$transaction` to default interactive transaction timeouts to `maxWait: 10000`, `timeout: 30000`. | High. Intersects directly with CAP-01 transaction duration requirements. | CRITICAL | **Class C** (Needs integration review) |
| 5 | `apps/web/src/server/sales/exchangeService.ts` | Modified | +3 / -0 | Exchange Transaction. Adds explicit transaction options (`maxWait: 10000, timeout: 30000`). | High. Exchange touches stock movements and sales locking. | CRITICAL | **Class C** (Needs integration review) |
| 6 | `apps/web/src/server/sales/returnService.ts` | Modified | +2 / -0 | Return Transaction. Sets return transaction timeout to `maxWait: 10000, timeout: 30000`. | High. Interacts with inventory restoration and refund ledgers. | CRITICAL | **Class C** (Needs integration review) |
| 7 | `apps/web/src/server/sales/saleCancelService.ts` | Modified | +3 / -0 | Sale Cancellation. Sets cancel transaction timeout to `maxWait: 10000, timeout: 30000`. | High. Interacts with stock reversal and ledger reversals. | CRITICAL | **Class C** (Needs integration review) |
| 8 | `apps/web/src/server/sales/saleService.ts` | Modified | +3 / -0 | Sale Transaction Core. Sets sale checkout transaction timeout to `maxWait: 10000, timeout: 30000`. | DIRECT. `saleService.ts` is the primary target file for CAP-01 implementation. | CRITICAL | **Class C** (Needs integration review) |

### Tracked Modifications in `D:/amburax-projects/AMBURAX-PULSE/G-POS`

| # | File Path | Status | Diff Size | Functional Area & Inferred Purpose | Interaction with CAP-01 | Risk of Loss | Classification |
|---|---|---|---|---|---|---|:---:|
| 1 | `PROJECT-DOCUMENTATION/README.md` | Modified | +2 / -1 | Architecture Documentation. Registers document 05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md in the project index. | Low (documentation index). | Medium | **Class A** (Preserve as-is) |

---

## 6. Phase 5 — Final Repository Safety Check

A post-backup check confirms:
- **0 files modified** during the audit.
- **0 files deleted or staged**.
- **Working trees in both checkouts are 100% identical to baseline**.
- **No secret credentials or environment values were output, read, or stored**.

Both repositories are now safely backed up and protected, with all patches and file snapshots ready for restore or reference prior to any implementation steps.
