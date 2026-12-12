# AMBURAX G-POS — PHASE C.4 SECURITY & PRIVACY REVIEW (WORKSTREAM D)

| Field | Value |
| :--- | :--- |
| **System** | AMBURAX G-POS (Enterprise Retail & Garment Point of Sale) |
| **Document ID** | `AMB-PHASE-C4-SEC-PRIV` |
| **Authority** | Project Owner |
| **Master Orchestrator** | AGENT 00 — Master Engineering Orchestrator |
| **Independent Reviewer** | ChatGPT |
| **Canonical Repository** | `D:/amburax-projects/AMBURAX-PULSE/G-POS` |
| **Branch / Baseline HEAD** | `feature/garment-product-flow` @ `b03c2e84030aec7f5311b40b5433a6937eea84fe` |
| **Date** | 2026-11-18 |
| **Priority** | **HIGH** |
| **Audit Mode** | Strictly Read-Only Code & RBAC Audit (Zero Production Customer Data Used; Zero Auth/Authz Weakening) |

---

## 1. Executive Summary

AGENT 00 completed a comprehensive read-only security and privacy review covering **`SEC-PRIV-01`** (customer debt exposure in general customer search) and all retained security blockers (**`SEC-ENV-01`**, **`AMB-SEC-02`**, **`AMB-SEC-03`**).

### Key Conclusions

1. **`SEC-PRIV-01` (HIGH — Confirmed Least-Privilege Violation):**
   - Commit `9ee5de25` (`2026-11-14`) added `getCustomersDueBatch()` directly into `searchCustomers()` (`apps/web/src/server/sales/customers.ts:137-145`).
   - Every authenticated POS user (including `CASHIER` and `SALES_REP`) calling `GET /api/v1/customers?q=...` receives **`dueMinor` (outstanding Khata debt)** AND **raw unmasked phone numbers** for up to **20 customers per keystroke** before any customer is selected.
   - Codebase trace proves that `/till` (`CustomerPanel.tsx`) **does not even display `dueMinor`**, while `/pos` (`CustomerPicker.tsx:516-519`) displays `dueMinor` in the dropdown preview before selection.
   - **Least-Privilege Recommendation:** Remove `dueMinor` from general `searchCustomers()` (`GET /api/v1/customers`), restoring the original privacy invariant tested by `customerUdhar.test.ts:153`. Fetch outstanding Khata debt **only after explicit customer selection** via a dedicated, permission-checked customer Khata summary endpoint (e.g., `GET /api/v1/customers/[id]/khata-summary`) restricted to authorized roles (`OWNER`, `STORE_MANAGER`, or Khata-permitted cashiers on an active credit checkout flow) with tenant/company scope enforcement.
2. **`SEC-ENV-01` (HIGH — Legacy Fallback Decryption Still Present):**
   - Write paths in `apps/web/src/server/commerce/crypto.ts:18-22` and `apps/web/src/server/ai/aiKey.ts:17-21` now require `AI_KEY_ENCRYPTION_KEY` (>= 32 chars).
   - **However**, `crypto.ts:28` still retains a **hardcoded literal fallback key** (`"amburax-pos-commerce-secret-key-32b"`) AND `DATABASE_URL` in `readKeys()`, and `aiKey.ts:24-27` still retains `legacyKey()` derived from `DATABASE_URL`. Furthermore, `apps/web/src/lib/env.ts` does **not** validate `AI_KEY_ENCRYPTION_KEY` at startup.
3. **`AMB-SEC-02` (HIGH — Client-Side PII Exposure & Unaudited Unmask Toggle):**
   - `apps/web/src/app/(app)/customers/page.tsx:298`, `CustomerDetailPanel.tsx:190`, `GET /api/v1/customers`, `PosTerminal.tsx:3192,3440`, `sales/[id]/page.tsx:285`, and `KhataBookClient.tsx:535` transmit **raw unmasked customer phone numbers** to the browser for all roles.
   - `CustomerPhoneCell.tsx:22-45` renders an interactive client-side `useState(false)` eye toggle that lets **any** logged-in employee reveal the full phone number locally with zero server authorization and zero audit log entry.
4. **`AMB-SEC-03` (HIGH — Unmasked Customer Phone on Printed Receipts & Invoices):**
   - `apps/web/src/client/hardware/escpos.ts:256`, `TaxInvoiceA4View.tsx:172-173`, and `ThermalPrinterModal.tsx:271` unconditionally print full unmasked `customerPhone` on thermal receipts and A4 invoices.

---

## 2. Deep-Dive Audit: `SEC-PRIV-01` (Customer Debt Exposure in General Search)

### 2.1 Affected Implementation
- **File:** `apps/web/src/server/sales/customers.ts`
  - Lines `25-30`: `CustomerHit` declares optional `dueMinor?: number`.
  - Lines `60-102`: `getCustomersDueBatch()` queries `sales` and `khata_payments` across up to 20 customer IDs per call.
  - Lines `104-146`: `searchCustomers()` performs a tenant-scoped `findMany` (limit `CUSTOMER_SEARCH_LIMIT = 20`) matching name or phone substring, then unconditionally calls `getCustomersDueBatch()` (lines 137–140) and attaches `dueMinor` to every returned `CustomerHit` (line 144).
- **Originating Commit:** `9ee5de25` (`2026-11-14`, *"feat: surface customer khata udhar balances in POS picker, customers table, and customer profile"*).
- **Broken Privacy Invariant:** `apps/web/src/test-integration/customerUdhar.test.ts:151-153`:
  ```ts
  const [hit] = await searchCustomers({ tenantId: T, query: "9000000001" });
  expect(hit).not.toHaveProperty("dueMinor");
  ```

### 2.2 Complete Inventory of Every API & UI Consumer of `searchCustomers()` and `dueMinor`

| Consumer Location | Consumer Type | Uses `searchCustomers`? | Reads `dueMinor`? | Role / Auth Gate | Workflow Necessity |
| :--- | :--- | :---: | :---: | :--- | :--- |
| `apps/web/src/app/api/v1/customers/route.ts:13-32` | HTTP API `GET /api/v1/customers?q=` | **YES** (line 22) | Returns full `results` array verbatim | `resolvePosContext()` only (any authenticated user with store access — `OWNER`, `STORE_MANAGER`, `CASHIER`, `SALES_REP`) | General POS autocomplete; does NOT need bulk debt for unselected search hits. |
| `apps/web/src/client/pos/posApi.ts:69` | Client API helper | Calls `GET /api/v1/customers` | Passes through `CustomerHit[]` | Session cookie | Transport wrapper for `/till` and `/pos`. |
| `apps/web/src/app/(app)/till/_components/CustomerPanel.tsx:51,115-136` | `/till` POS UI | **YES** (via `posApi`) | **NO** (renders only `hit.name` & `hit.phone`) | Authenticated till user | **Zero need for `dueMinor` in search results.** |
| `apps/web/src/app/(app)/pos/CustomerPicker.tsx:13,205,332,516-519` | `/pos` Quick POS UI | **YES** (`GET /api/v1/customers`) | **YES** (renders `hit.dueMinor` badge on every dropdown item + attached pill) | Authenticated POS user | **Convenience only** in dropdown; legitimate POS need exists **only after selecting a specific customer** when initiating Udhar or collecting Khata payment. |
| `apps/web/src/app/(app)/pos/PosTerminal.tsx:913,1012` | `/pos` Terminal state | Indirect (via `CustomerPicker`) | **YES** (`customer?.dueMinor` for the single attached customer) | Authenticated POS user | Only needs single selected customer's Khata eligibility/due (not 20 search candidates). |
| `apps/web/src/app/(app)/customers/page.tsx:285-287,355-357` | Customers workspace (SSR) | No (uses `listCustomers()`) | **YES** (table badge) | App session (`requireSession` — verify role scoping) | Back-office CRM view; should enforce Khata view permission rather than universal staff exposure. |
| `apps/web/src/app/(app)/customers/CustomerDetailPanel.tsx:176-315` & `[id]/page.tsx:131` | Customer Profile Detail | No (uses `getCustomerDetail()`) | **YES** | App session | Single-customer detail view; should gate Khata section by role/permission. |
| `apps/web/src/app/(app)/khata/KhataBookClient.tsx` | Khata Book Workspace | No (uses `khataBook.ts`) | **YES** | Dedicated Khata workspace | Legitimate Khata collections workflow; must remain role-restricted (`OWNER` / `STORE_MANAGER` / authorized Khata collector). |

### 2.3 Security, Privacy & Performance Impact of Current Design
1. **Bulk Financial Information Disclosure (Over-Privilege / Horizontal Enumeration):** Typing a single common character (`"a"`, `"s"`, `"9"`) in `GET /api/v1/customers?q=a` returns up to 20 customers' personal debt balances to any low-privilege staff member (or shoulder-surfing bystander at a crowded garment counter watching the POS screen).
2. **Zero Role Differentiation:** `GET /api/v1/customers` checks only `resolvePosContext(sessionToken)`. A junior sales associate or temporary festival cashier receives identical financial debt data as the business owner.
3. **Unnecessary Database Overhead on Every Keystroke:** Every debounced keystroke (200 ms) triggers **two extra raw aggregate queries** (`sales` + `khata_payments` `GROUP BY customerId`) inside `getCustomersDueBatch()`, degrading POS responsiveness under load.
4. **Dual-Ledger Inconsistency:** `getCustomersDueBatch()` reads `sales - khata_payments` instead of `khata_receivable_entries` (see `FIN-KHATA-DRIFT-01`), meaning the exposed figure can disagree with the authoritative Khata ledger.

### 2.4 Role-Based Customer Visibility Matrix (Recommended Least-Privilege Model)

| Data Element | `OWNER` | `STORE_MANAGER` | `CASHIER` (Authorized Till) | `SALES_REP` / Floor Staff | Notes |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Customer Name | Full | Full | Full | Full | Needed to identify customer at counter. |
| Customer Phone (Search / List) | Masked (`******1234`) + audited unmask | Masked (`******1234`) + audited unmask | Masked (`******1234`) | Masked (`******1234`) | Exact phone search still matches server-side without returning full digits (`AMB-SEC-02`). |
| Customer Phone (Unmask Action) | Permitted (server-audited) | Permitted (server-audited) | **Denied** (unless dedicated verified workflow) | **Denied** | Eliminates client-side raw phone payload & toggle. |
| Khata `dueMinor` in General Search (`GET /api/v1/customers`) | **OMITTED** | **OMITTED** | **OMITTED** | **OMITTED** | **Zero debt exposure in search autocomplete (`SEC-PRIV-01`).** |
| Khata `dueMinor` / Credit Limit on **Selected Customer** (`GET /api/v1/customers/[id]/khata`) | Full balance + credit mode + limit | Full balance + credit mode + limit | **Eligibility + selected balance only** (if store/company Khata enabled & role authorized) | **Denied** | Triggered only after explicit customer attachment, never in bulk search. |
| Thermal Receipt / A4 Invoice Phone (`AMB-SEC-03`) | Masked (`******1234`) by default | Masked (`******1234`) by default | Masked (`******1234`) | Masked (`******1234`) | Full phone/GSTIN only on explicit B2B Tax Invoice when required. |

### 2.5 Least-Privilege Architectural Recommendation for `SEC-PRIV-01`
1. **Remove `getCustomersDueBatch()` and `dueMinor` from `searchCustomers()`** (`apps/web/src/server/sales/customers.ts:137-145`) so `GET /api/v1/customers` returns only `{ id, name, maskedPhone }` (or `phone` masked per `AMB-SEC-02`). This immediately restores the `customerUdhar.test.ts:153` privacy invariant and removes 2 SQL queries per search keystroke.
2. **Introduce / Use Authorized Single-Customer Khata Lookup:** Create or route through a permission-gated endpoint `GET /api/v1/customers/[id]/khata-summary` (checking `resolvePosContext` + role permission for Khata visibility, tenant-scoped, returning `dueMinor`, `creditMode`, `availableCreditMinor` from authoritative `khata_receivable_entries`).
3. **Update `CustomerPicker.tsx` & `PosTerminal.tsx`:** Remove `dueMinor` badges from the unselected dropdown list (`CustomerPicker.tsx:516-519`). After the operator explicitly selects/attaches a customer, fetch `/api/v1/customers/[id]/khata-summary` (if the user's role permits Khata viewing) to populate `customerDueMinor` on the attached customer badge and Udhar tender panel.

---

## 3. Retained Security Blocker Verification (`SEC-ENV-01`, `AMB-SEC-02`, `AMB-SEC-03`)

### 3.1 `SEC-ENV-01` — Legacy Hardcoded & `DATABASE_URL` Cryptographic Key Fallbacks
- **Severity:** **HIGH**
- **Verified Exact Code Locations:**
  - `apps/web/src/server/commerce/crypto.ts:24-32`:
    ```ts
    function readKeys(): Buffer[] {
      const keys: Buffer[] = [];
      const s = process.env.AI_KEY_ENCRYPTION_KEY?.trim();
      if (s && s.length >= 32) keys.push(createHash("sha256").update(s).digest());
      for (const legacy of [process.env.DATABASE_URL?.trim(), "amburax-pos-commerce-secret-key-32b"]) {
        if (legacy) keys.push(createHash("sha256").update(legacy).digest());
      }
      return keys;
    }
    ```
  - `apps/web/src/server/ai/aiKey.ts:23-27`:
    ```ts
    function legacyKey(): Buffer | null {
      const raw = process.env.DATABASE_URL?.trim();
      return raw ? createHash("sha256").update(raw).digest() : null;
    }
    ```
  - `apps/web/src/lib/env.ts:3-78`: Does **not** declare or validate `AI_KEY_ENCRYPTION_KEY` (only `DATABASE_URL`, session/auth params, and `INTERNAL_SERVICE_KEY`).
- **Risk Assessment:**
  - Encryption of new secrets is already protected by `AI_KEY_ENCRYPTION_KEY` (>= 32 chars).
  - However, retaining a hardcoded literal key (`"amburax-pos-commerce-secret-key-32b"`) in source control violates secret-hygiene standards (CWE-798), triggers SAST blockers, and means any legacy ciphertext encrypted under that key or `DATABASE_URL` remains decryptable by anyone holding repo access or DB credentials.
  - Because `env.ts` does not enforce `AI_KEY_ENCRYPTION_KEY` in production, a misconfigured deployment can boot silently and fail at runtime when saving marketplace or AI keys.
- **Recommended Fix:**
  1. Run a one-time key-rotation verification script in any non-empty environment to re-encrypt any legacy `v1` ciphertexts under `AI_KEY_ENCRYPTION_KEY` (0 production records exist today — clean slate!).
  2. Remove `"amburax-pos-commerce-secret-key-32b"` and `process.env.DATABASE_URL` from `crypto.ts:28` and remove `legacyKey()` from `aiKey.ts:24-36`.
  3. Add `AI_KEY_ENCRYPTION_KEY` validation to `apps/web/src/lib/env.ts` (required >= 32 chars when `NODE_ENV === "production"`, optional with explicit warning/guard in local test/dev).
- **Regression Tests:** Unit tests asserting `decryptSecret()` rejects ciphertexts encrypted with `"amburax-pos-commerce-secret-key-32b"` or `DATABASE_URL`, and `env.ts` fails closed in production mode when `AI_KEY_ENCRYPTION_KEY` is missing or `< 32` chars.

### 3.2 `AMB-SEC-02` — Unmasked Customer PII Exposure in Browser & Unaudited Unmask Toggle
- **Severity:** **HIGH**
- **Verified Exact Code Locations:**
  - `apps/web/src/app/(app)/customers/CustomerPhoneCell.tsx:22-45` — accepts raw `phone: string` prop and provides a client-side `useState(false)` button allowing any user to unmask the full phone number locally with no RBAC check and no audit log.
  - `apps/web/src/app/(app)/customers/page.tsx:298` & `CustomerDetailPanel.tsx:190` — pass raw `customer.phone` into client components.
  - `apps/web/src/app/api/v1/customers/route.ts:22-27` — returns raw `phone` in search hits.
  - `apps/web/src/app/(app)/pos/PosTerminal.tsx:3192,3440` & `apps/web/src/app/(app)/sales/[id]/page.tsx:231,285` — pass raw `customer.phone` to receipt/WhatsApp client props.
  - `apps/web/src/app/(app)/sales/imported/page.tsx:108` — renders raw `r.customerPhone`.
- **Risk Assessment:** Any cashier or temporary staff member can harvest the full customer phone directory from browser network responses or SSR React props (`__NEXT_DATA__` / RSC flight payload) and click the unmask toggle with zero audit trail — creating data-theft and India DPDP Act 2023 compliance exposure.
- **Recommended Fix:**
  1. Introduce a shared server-side masking helper `maskPhone(phone)` (e.g., `******1234` preserving last 4 digits) and return **only masked phone** in `searchCustomers()`, `listCustomers()`, `getCustomerDetail()` (for non-privileged roles), and SSR props.
  2. Replace the client-side `CustomerPhoneCell` state toggle with a server action / API endpoint (`POST /api/v1/customers/[id]/reveal-phone`) gated strictly to `OWNER` and `STORE_MANAGER` that writes a transactional `writeAuditLog` (`customer.phone_revealed`, actor, customerId, correlationId, IP) before returning the full phone number.
  3. For WhatsApp receipt dispatch (`WhatsAppReceiptButton.tsx`), initiate or resolve the send server-side (or require authorized role / customer-typed phone confirmation) so unmasked stored numbers are never pre-populated into cashier DOM inputs.
- **Regression Tests:** Integration + Playwright tests verifying (a) `GET /api/v1/customers` never returns full 10-digit phone numbers in JSON, (b) `CASHIER` receives HTTP `403` on reveal-phone endpoint, (c) `OWNER`/`STORE_MANAGER` reveal succeeds and inserts an `audit_logs` record.

### 3.3 `AMB-SEC-03` — Unmasked Customer Phone Numbers Printed on Thermal Receipts & Invoices
- **Severity:** **HIGH**
- **Verified Exact Code Locations:**
  - `apps/web/src/client/hardware/escpos.ts:256`:
    `p.align("left").line(\`Customer: ${data.customerName}${data.customerPhone ? \` (${data.customerPhone})\` : ""}\`);`
  - `apps/web/src/client/hardware/TaxInvoiceA4View.tsx:172-173`:
    `{receiptData.customerPhone && <span className="text-slate-500 ml-2">({receiptData.customerPhone})</span>}`
  - `apps/web/src/client/hardware/ThermalPrinterModal.tsx:271`:
    `{props.receiptData.customerPhone ? \` (${props.receiptData.customerPhone})\` : ""}`
  - Existing unit tests (`apps/web/src/test/escposHardware.test.ts:15` & `apps/web/src/test/receiptFormats.test.ts`) pass raw `"9876543210"`.
- **Risk Assessment:** Discarded thermal bills at retail exits and shared counter print previews expose full customer mobile numbers in plain text, violating customer privacy expectations and DPDP data-minimization principles.
- **Recommended Fix:**
  1. Mask `customerPhone` (`******3210`) by default inside `escpos.ts`, `TaxInvoiceA4View.tsx`, and `ThermalPrinterModal.tsx` (and ideally already masked at the server `ReceiptData` serialization boundary in `saleQueries.ts` / `saleService.ts`).
  2. Only print unmasked contact details on explicit B2B Tax Invoices where the buyer supplies a GSTIN and statutory invoice formatting is explicitly requested (subject to CA GST confirmation `TSK-018`).
- **Regression Tests:** Update and expand `escposHardware.test.ts` and `receiptFormats.test.ts` to assert full 10-digit phone numbers **do not appear** in ESC/POS byte buffers or A4 retail receipt HTML, while masked last-4 digits (`******3210`) render cleanly.

---

## 4. Consolidated Security & Privacy Remediation Summary

| Finding ID | Severity | Primary Files | Approval Required | Closure Criteria |
| :--- | :---: | :--- | :---: | :--- |
| **`SEC-PRIV-01`** | **HIGH** | `customers.ts`, `api/v1/customers/route.ts`, `CustomerPicker.tsx`, `PosTerminal.tsx`, new `api/v1/customers/[id]/khata-summary/route.ts` | **Owner Approval** | `searchCustomers()` omits `dueMinor`; `customerUdhar.test.ts:153` passes unchanged; selected-customer Khata lookup is role-gated & verified. |
| **`SEC-ENV-01`** | **HIGH** | `commerce/crypto.ts`, `ai/aiKey.ts`, `lib/env.ts` | **Owner Approval** | Hardcoded key & `DATABASE_URL` decrypt fallbacks removed; `env.ts` enforces `AI_KEY_ENCRYPTION_KEY >= 32` in prod; unit tests verify rejection of legacy keys. |
| **`AMB-SEC-02`** | **HIGH** | `CustomerPhoneCell.tsx`, `customers/page.tsx`, `CustomerDetailPanel.tsx`, `customers.ts`, `api/v1/customers/[id]/reveal-phone/route.ts` | **Owner Approval** | Server transmits only masked phones to browsers; unmasking restricted to `OWNER`/`STORE_MANAGER` via audited server endpoint; integration & E2E tests pass. |
| **`AMB-SEC-03`** | **HIGH** | `escpos.ts`, `TaxInvoiceA4View.tsx`, `ThermalPrinterModal.tsx`, `PosTerminal.tsx`, `sales/[id]/page.tsx` | **Owner Approval** | Retail ESC/POS & A4 outputs print masked phone (`******1234`); unit tests assert raw 10-digit mobile never appears in print buffer. |

---

**Certified by:**  
AGENT 00 — Master Engineering Orchestrator  
*(Independent Read-Only Security & Privacy Audit — Zero Auth Weakening, Zero Production Data Accessed)*
