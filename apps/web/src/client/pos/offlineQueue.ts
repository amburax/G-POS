import type { ApiResult } from "@/client/platform/apiClient";

/**
 * The offline checkout queue (FR-OFF-01 / FR-OFF-02, Owner decision D-01).
 *
 * When the till cannot reach the server, a cash or UPI bill is kept on this device and sent later.
 * Three rules shape everything in this file:
 *
 * 1. **The client never numbers a bill.** A queued bill has no bill number until the server
 *    accepts it; the server is the only source of bill numbers. The cashier hands over an offline
 *    slip that says so, and the number arrives with the replay.
 * 2. **One key per bill, for ever.** The idempotency key is generated once, before the bill's
 *    first attempt, and every replay sends the identical request under it. The server's
 *    `@@unique([tenantId, idempotencyKey])` turns a repeat into "here is the sale you already made",
 *    so a replay after a lost answer can never ring the bill twice.
 * 3. **Nothing is dropped silently.** A refusal (a changed price, a withdrawn item) leaves the bill
 *    in the queue as `failed`, with the server's reason, until a person deals with it.
 *
 * Only pure logic lives here, plus a storage interface so the logic is testable without a browser.
 * The IndexedDB storage is in `offlineStore.ts`; the React wiring is `useOfflineQueue.ts`.
 */

/** The exact body `POST /api/v1/sales` receives. Replayed unchanged. */
export interface OfflineSaleRequest {
  idempotencyKey: string;
  lines: { variantId: string; quantity: number; unitPriceMinor?: number; batchChoice?: "old" | "new" }[];
  customerId?: string | null;
  posSessionId?: string | null;
  discountMinor?: number;
  discountReason?: string | null;
  discountApproval?: { approverUserId: string; pin: string } | null;
  onAccountMinor?: number;
  creditApproval?: { approverUserId: string; pin: string } | null;
  payment?: { method: string; amountMinor?: number; reference?: string };
  payments?: { method: string; amountMinor: number; reference?: string }[];
}

/** What the temporary receipt shows. A preview from the till, never a tax invoice. */
export interface OfflineSlip {
  storeName: string;
  storeCode: string;
  cashierName: string;
  customerName: string | null;
  lines: { name: string; quantity: number; unitPriceMinor: number; lineTotalMinor: number }[];
  subtotalMinor: number;
  taxMinor: number;
  discountMinor: number;
  totalMinor: number;
  payments: { method: "CASH" | "UPI"; amountMinor: number; reference: string | null }[];
}

export type QueuedBillStatus = "pending" | "failed" | "synced";

export interface QueuedBillError {
  code: string;
  message: string;
  status: number | null;
}

/** What the server returned once the bill went through. */
export interface SyncedSale {
  id: string;
  billNumber: string;
  totalMinor: number;
  completedAt: string;
  /** True when the server already had this bill (an earlier attempt landed). */
  duplicate: boolean;
}

export interface QueuedBill {
  idempotencyKey: string;
  request: OfflineSaleRequest;
  slip: OfflineSlip;
  /** Epoch ms. The slip's time, and the replay order (oldest first). */
  createdAt: number;
  status: QueuedBillStatus;
  attempts: number;
  /** Epoch ms before which the automatic replay leaves this bill alone (backoff). 0 = now. */
  nextAttemptAt: number;
  lastError: QueuedBillError | null;
  sale: SyncedSale | null;
  syncedAt: number | null;
}

/** Where queued bills live. IndexedDB in the browser; a Map in tests. */
export interface QueueStorage {
  getAll(): Promise<QueuedBill[]>;
  get(idempotencyKey: string): Promise<QueuedBill | undefined>;
  put(bill: QueuedBill): Promise<void>;
  delete(idempotencyKey: string): Promise<void>;
}

export function memoryQueueStorage(initial: QueuedBill[] = []): QueueStorage & { dump(): QueuedBill[] } {
  const rows = new Map<string, QueuedBill>(initial.map((bill) => [bill.idempotencyKey, structuredClone(bill)]));
  return {
    async getAll() {
      return [...rows.values()].map((bill) => structuredClone(bill));
    },
    async get(key) {
      const bill = rows.get(key);
      return bill ? structuredClone(bill) : undefined;
    },
    async put(bill) {
      rows.set(bill.idempotencyKey, structuredClone(bill));
    },
    async delete(key) {
      rows.delete(key);
    },
    dump() {
      return [...rows.values()].map((bill) => structuredClone(bill));
    },
  };
}

/* ------------------------------------------------------------------ eligibility */

export const OFFLINE_SLIP_NOTICE =
  "Offline slip - not a tax invoice. The bill number is given when the till reconnects.";

/** Tenders that draw on a balance only the server knows. Never allowed offline. */
export type LiveBalanceTender = "gift card" | "advance" | "store credit" | "loyalty points";

export type OfflineEligibility = { ok: true } | { ok: false; reason: string };

/**
 * May this bill be taken while the till is offline?
 *
 * Cash, and UPI with the reference typed from the customer's app, only. Udhar, gift cards,
 * advances, store credit and loyalty points need live balances; a card or a manager's PIN
 * approval needs the server to check it (and a PIN must never be written to this device).
 */
export function offlineEligibility(
  request: Pick<OfflineSaleRequest, "payment" | "payments" | "onAccountMinor" | "creditApproval" | "discountApproval">,
  options: { liveBalanceTenders?: LiveBalanceTender[] } = {},
): OfflineEligibility {
  const tenders = options.liveBalanceTenders ?? [];
  if (tenders.length > 0) {
    return {
      ok: false,
      reason: `Paying with ${tenders[0]} needs the internet to check the balance. Take cash or UPI, or wait until the till reconnects.`,
    };
  }
  if ((request.onAccountMinor ?? 0) > 0 || request.creditApproval) {
    return {
      ok: false,
      reason: "Udhar needs the internet to check the customer's khata limit. Take cash or UPI, or wait until the till reconnects.",
    };
  }
  if (request.discountApproval) {
    return {
      ok: false,
      reason: "A discount that needs a manager's PIN can't be checked offline. Remove it, or wait until the till reconnects.",
    };
  }
  const rows = request.payments ?? (request.payment ? [request.payment] : []);
  if (rows.length === 0) {
    return { ok: false, reason: "Choose cash or UPI to take this bill offline." };
  }
  for (const row of rows) {
    if (row.method === "CASH") continue;
    if (row.method === "UPI") {
      if (!row.reference || row.reference.trim().length === 0) {
        return { ok: false, reason: "Offline UPI needs the reference from the customer's app. Type it in the Reference box." };
      }
      continue;
    }
    if (row.method === "CARD") {
      return { ok: false, reason: "Card payments need the internet. Take cash or UPI while the till is offline." };
    }
    return { ok: false, reason: "Only cash or UPI can be taken while the till is offline." };
  }
  return { ok: true };
}

/* ------------------------------------------------------------------ queueing */

export function newQueuedBill(request: OfflineSaleRequest, slip: OfflineSlip, now: number): QueuedBill {
  return {
    idempotencyKey: request.idempotencyKey,
    request: structuredClone(request),
    slip: structuredClone(slip),
    createdAt: now,
    status: "pending",
    attempts: 0,
    nextAttemptAt: 0,
    lastError: null,
    sale: null,
    syncedAt: null,
  };
}

/**
 * Put a bill in the queue. A bill already queued under the same key is left exactly as it is:
 * the key names one bill, and a second enqueue (a double tap, a re-render) must not reset it.
 */
export async function enqueueBill(storage: QueueStorage, bill: QueuedBill): Promise<QueuedBill> {
  const existing = await storage.get(bill.idempotencyKey);
  if (existing) return existing;
  await storage.put(bill);
  return bill;
}

/** Short reference printed on the slip so a cashier can find it in the queue. Not a bill number. */
export function slipReference(idempotencyKey: string): string {
  const hex = idempotencyKey.replace(/^bill-/, "").replace(/[^0-9a-f]/gi, "");
  return (hex.slice(0, 8) || idempotencyKey.slice(-8)).toUpperCase();
}

/* ------------------------------------------------------------------ replay */

/** Wait before the next automatic try after the n-th transient failure: 5 s, 10 s, 20 s … 5 min. */
export function replayBackoffMs(attempts: number): number {
  const n = Math.max(1, attempts);
  return Math.min(5_000 * 2 ** (n - 1), 5 * 60_000);
}

export type ReplayOutcome =
  | { kind: "synced"; sale: SyncedSale }
  /** The server decided no. Stays in the queue as failed until a person retries it. */
  | { kind: "rejected"; error: QueuedBillError }
  /** No answer, or the server is struggling. Try again later; nothing is known to be wrong. */
  | { kind: "retry_later"; error: QueuedBillError }
  /** The session expired. Every bill would fail the same way, so stop until sign-in. */
  | { kind: "signed_out"; error: QueuedBillError };

export type SaleAnswer = ApiResult<{
  sale: { id: string; billNumber: string; totalMinor: number; completedAt: string };
  duplicate?: boolean;
}>;

export function classifyReplay(result: SaleAnswer): ReplayOutcome {
  if (result.ok) {
    const sale = result.data.sale;
    return {
      kind: "synced",
      sale: {
        id: sale.id,
        billNumber: sale.billNumber,
        totalMinor: sale.totalMinor,
        completedAt: sale.completedAt,
        duplicate: result.data.duplicate === true,
      },
    };
  }
  if (result.kind !== "api") {
    return {
      kind: "retry_later",
      error: { code: result.kind, message: "No answer from the server. The till will try again.", status: null },
    };
  }
  const error = { code: result.code, message: result.message || "The server refused this bill.", status: result.status };
  if (result.status === 401) {
    return { kind: "signed_out", error: { ...error, message: "Signed out. Sign in again and queued bills will send." } };
  }
  if (result.status === 408 || result.status === 429 || result.status >= 500) {
    return { kind: "retry_later", error: { ...error, message: "The server is busy. The till will try again." } };
  }
  return { kind: "rejected", error };
}

export interface ReplaySummary {
  synced: number;
  failed: number;
  /** True when the run stopped early on a transient error or a sign-out. */
  stopped: boolean;
}

/**
 * Send pending bills, oldest first, each with its own unchanged request and key.
 *
 * A refusal marks that bill failed and moves on (one bad bill must not hold up the rest). No
 * answer stops the run, because the next bill would meet the same dead line; that bill gets a
 * backoff so the periodic retry does not hammer a server that is down. `force` ignores the
 * backoff: the browser just came back online, or a person pressed Retry.
 */
export async function replayQueue(deps: {
  storage: QueueStorage;
  send: (request: OfflineSaleRequest) => Promise<SaleAnswer>;
  now: () => number;
  force?: boolean;
}): Promise<ReplaySummary> {
  const pending = (await deps.storage.getAll())
    .filter((bill) => bill.status === "pending")
    .sort((a, b) => a.createdAt - b.createdAt);
  const summary: ReplaySummary = { synced: 0, failed: 0, stopped: false };
  if (pending.length === 0) return summary;
  // Strict order: if the oldest bill is still backing off, the whole queue waits with it.
  if (!deps.force && pending[0]!.nextAttemptAt > deps.now()) return summary;

  for (const bill of pending) {
    let outcome: ReplayOutcome;
    try {
      outcome = classifyReplay(await deps.send(bill.request));
    } catch {
      outcome = {
        kind: "retry_later",
        error: { code: "network", message: "No answer from the server. The till will try again.", status: null },
      };
    }
    const attempts = bill.attempts + 1;
    switch (outcome.kind) {
      case "synced":
        await deps.storage.put({
          ...bill,
          status: "synced",
          attempts,
          lastError: null,
          nextAttemptAt: 0,
          sale: outcome.sale,
          syncedAt: deps.now(),
        });
        summary.synced += 1;
        break;
      case "rejected":
        await deps.storage.put({ ...bill, status: "failed", attempts, lastError: outcome.error, nextAttemptAt: 0 });
        summary.failed += 1;
        break;
      case "retry_later":
        await deps.storage.put({
          ...bill,
          attempts,
          lastError: outcome.error,
          nextAttemptAt: deps.now() + replayBackoffMs(attempts),
        });
        summary.stopped = true;
        return summary;
      case "signed_out":
        await deps.storage.put({ ...bill, lastError: outcome.error });
        summary.stopped = true;
        return summary;
    }
  }
  return summary;
}

/* ------------------------------------------------------------------ manager approval (D-13) */

/** Refusals a manager may override by sending the bill at the prices the customer paid. */
export const PRICE_APPROVABLE_CODES: readonly string[] = ["price_mismatch", "inactive_variant"];

/** Was this bill refused for a changed price or a withdrawn item (owner D-13)? */
export function needsPriceApproval(bill: QueuedBill): boolean {
  return bill.status === "failed" && bill.lastError !== null && PRICE_APPROVABLE_CODES.includes(bill.lastError.code);
}

export type ApprovalOutcome = ReplayOutcome | { kind: "not_found" };

/**
 * Owner D-13: send one refused bill again, unchanged and under its own key, with an owner's or
 * store manager's PIN approving the prices the customer paid. The PIN travels in this one request
 * and is never written to the device: the stored request stays exactly as queued.
 *
 * A refused approval (wrong PIN, locked, not an approver) leaves the bill as it was, so the
 * approval can be tried again; any other refusal is recorded on the bill like a replay's.
 */
export async function sendWithPriceApproval(deps: {
  storage: QueueStorage;
  send: (request: OfflineSaleRequest & { priceApproval: { approverUserId: string; pin: string } }) => Promise<SaleAnswer>;
  now: () => number;
  idempotencyKey: string;
  approval: { approverUserId: string; pin: string };
}): Promise<ApprovalOutcome> {
  const bill = await deps.storage.get(deps.idempotencyKey);
  if (!bill || bill.status !== "failed") return { kind: "not_found" };
  let outcome: ReplayOutcome;
  try {
    outcome = classifyReplay(await deps.send({ ...bill.request, priceApproval: deps.approval }));
  } catch {
    outcome = { kind: "retry_later", error: { code: "network", message: "No answer from the server. Try again.", status: null } };
  }
  const attempts = bill.attempts + 1;
  if (outcome.kind === "synced") {
    await deps.storage.put({ ...bill, status: "synced", attempts, lastError: null, nextAttemptAt: 0, sale: outcome.sale, syncedAt: deps.now() });
  } else if (outcome.kind === "rejected" && outcome.error.code !== "price_approval_refused") {
    await deps.storage.put({ ...bill, attempts, lastError: outcome.error });
  }
  return outcome;
}

/** A person pressed Retry on a failed (or waiting) bill: back to pending, no backoff. */
export async function markForRetry(storage: QueueStorage, idempotencyKey: string): Promise<boolean> {
  const bill = await storage.get(idempotencyKey);
  if (!bill || bill.status === "synced") return false;
  await storage.put({ ...bill, status: "pending", nextAttemptAt: 0 });
  return true;
}

/** Synced bills are kept for reprinting, then forgotten after `maxAgeMs`. Unsynced bills never are. */
export async function pruneSynced(storage: QueueStorage, now: number, maxAgeMs = 7 * 24 * 60 * 60_000): Promise<number> {
  let removed = 0;
  for (const bill of await storage.getAll()) {
    if (bill.status === "synced" && bill.syncedAt !== null && now - bill.syncedAt > maxAgeMs) {
      await storage.delete(bill.idempotencyKey);
      removed += 1;
    }
  }
  return removed;
}

export interface QueueCounts {
  pending: number;
  failed: number;
  synced: number;
  /** Bills still owed to the server: pending plus failed. What the indicator shows. */
  unsent: number;
}

export function queueCounts(bills: QueuedBill[]): QueueCounts {
  const pending = bills.filter((bill) => bill.status === "pending").length;
  const failed = bills.filter((bill) => bill.status === "failed").length;
  const synced = bills.filter((bill) => bill.status === "synced").length;
  return { pending, failed, synced, unsent: pending + failed };
}
