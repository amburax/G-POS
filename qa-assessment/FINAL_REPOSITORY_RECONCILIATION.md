# AMBURAX G-POS — FINAL REPOSITORY RECONCILIATION AUDIT

| Field | Value |
| :--- | :--- |
| **Document Reference** | AMB-REPO-RECON-FINAL-01 |
| **Date** | 2026-11-17T00:45:00+05:30 |
| **Authority** | AGENT 00 — MASTER ENGINEERING ORCHESTRATOR |
| **Status** | **APPROVED — CANONICAL REPOSITORY DESIGNATED — 100% BACKUP VERIFIED** |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Base Branch** | `feature/garment-product-flow` |
| **Base Commit SHA** | `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Remote URL** | `https://github.com/amburax/G-POS.git` |

---

## 1. Executive Summary & Comparative Topology

A thorough, forensic reconciliation audit was conducted across all G-POS repositories present on drive `D:`. Two checkouts were investigated:

```
[Repository A: Canonical GitHub Checkout]
Location: D:/amburax-projects/AMBURAX-PULSE/G-POS
Remote:   origin -> https://github.com/amburax/G-POS.git
Branch:   feature/garment-product-flow
HEAD SHA: b03c2e84030aec7f5311b40b5433a6937eea84fe
Status:   Up to date with origin/feature/garment-product-flow

[Repository B: Legacy Local-Bundle Checkout]
Location: D:/amburax-projects/G-POS
Remote:   origin -> D:\backups\gpos-clean-2026-10-23.bundle
Branch:   feature/garment-product-flow
HEAD SHA: f977feb4f07801faa3099ec5a9dc05aa981bf948
Status:   135 commits behind Repository A; local uncommitted experimental changes
```

---

## 2. Commit Ancestry & Mathematical Proof

Git ancestry analysis confirms:
* **Ancestry Command:** `git merge-base --is-ancestor f977feb b03c2e8` returned exit code `0` (`TRUE`).
* Commit `f977feb` (HEAD of Repository B) is an ancestor of commit `b03c2e8` (HEAD of Repository A).
* Repository A contains **135 forward commits** beyond Repository B's base. These commits incorporate:
  1. Complete GST compliance rules (refuse composition scheme, place of supply follow delivery state).
  2. Sequential in-store EAN-13 barcode generation per tenant.
  3. Neon PostgreSQL pooling with `directUrl` configuration.
  4. Outbox locking and transactional claim leases.
  5. Interactive transaction timeout extensions in `apps/web/src/server/db.ts`.
  6. Multi-variant product catalog workflows and garment seed data.
  7. Full component and E2E test suite integration.

---

## 3. External Backup Verification & SHA-256 Parity

The external backup at `D:\AMBURAX-REPOSITORY-BACKUPS\G-POS\backup-20261115-193858` was verified against live disk state:

| Repository Target | Backed-up Files | Verification Method | Hash Parity Status |
| :--- | :---: | :---: | :---: |
| **AMBURAX-PULSE-G-POS (Repo A)** | 4 files | SHA-256 vs. `manifest.json` | **100% MATCH (0 Mismatches)** |
| **G-POS (Repo B)** | 10 files | SHA-256 vs. `manifest.json` | **100% MATCH (0 Mismatches)** |

All modified files, unstaged patches, working tree patches, and metadata files in the backup are intact and bit-for-bit identical to the working trees.

---

## 4. Working Tree Inventory & Change Classification

### Repository A (`D:/amburax-projects/AMBURAX-PULSE/G-POS`) — CANONICAL
* **Tracked Modified (1 file):**
  - `PROJECT-DOCUMENTATION/README.md` (Registers documentation index entry)
* **Untracked (2 items):**
  - `PROJECT-DOCUMENTATION/03-Architecture/05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md`
  - `qa-assessment/` (`CAP-01-INDEPENDENT-DESIGN-REVIEW.md`, `CAP-01-SALE-TRANSACTION-OPTIMIZATION.md`, `PRE_CAP01_REPOSITORY_PROTECTION_REPORT.md`)
* **Code State:** `apps/web/` is 100% clean and unmodified.

### Repository B (`D:/amburax-projects/G-POS`) — LEGACY / PROTECTED IN BACKUP
* Contains 8 modified files from an older local experiment. These modifications have been safely extracted into `D:\AMBURAX-REPOSITORY-BACKUPS\G-POS\backup-20261115-193858\G-POS\patches\working-tree.patch`.
* Repository B will NOT be used for implementation.

---

## 5. Formal Safety Gates & Rules of Engagement

1. **Canonical Repository Designation:** All engineering, testing, documentation, and agent operations must execute within:
   ```
   D:/amburax-projects/AMBURAX-PULSE/G-POS
   ```
2. **Base Commit:** `b03c2e84030aec7f5311b40b5433a6937eea84fe` on branch `feature/garment-product-flow`.
3. **Protected Files:** `PROJECT-DOCUMENTATION/README.md` and `PROJECT-DOCUMENTATION/03-Architecture/05-DATABASE-CAPACITY-AND-WORKLOAD-MODEL.md` must not be deleted or overwritten.
4. **Isolated Workspaces:** Any future implementation work must use isolated Git worktrees (`git worktree add`) branched from `b03c2e8`.
5. **No Code Mutations during Phase A:** All Phase A investigations are strictly read-only.
