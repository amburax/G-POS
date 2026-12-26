import { describe, expect, it, vi } from "vitest";
import {
  classifyReplay,
  enqueueBill,
  markForRetry,
  needsPriceApproval,
  sendWithPriceApproval,
  memoryQueueStorage,
  newQueuedBill,
  offlineEligibility,
  pruneSynced,
  queueCounts,
  replayBackoffMs,
  replayQueue,
  slipReference,
  type OfflineSaleRequest,
  type OfflineSlip,
  type SaleAnswer,
} from "@/client/pos/offlineQueue";
import { completionReducer } from "@/client/pos/completion";

/**
 * OFF-02 / OFF-03: the offline checkout queue and its replay, without a browser.
 * The storage is the in-memory adapter; the server is a scripted `send`.
 */

const SLIP: OfflineSlip = {
  storeName: "Linking Road",
  storeCode: "LR-01",
  cashierName: "Asha",
  customerName: null,
  lines: [{ name: "Cotton Shirt", quantity: 1, unitPriceMinor: 10000, lineTotalMinor: 10000 }],
  subtotalMinor: 9524,
  taxMinor: 476,
  discountMinor: 0,
  totalMinor: 10000,
  payments: [{ method: "CASH", amountMinor: 10000, reference: null }],
};

function request(key: string, overrides: Partial<OfflineSaleRequest> = {}): OfflineSaleRequest {
  return {
    idempotencyKey: key,
    lines: [{ variantId: "var-1", quantity: 1, unitPriceMinor: 10000 }],
    customerId: null,
    posSessionId: "sess-1",
    payment: { method: "CASH" },
    ...overrides,
  };
}

function ok(billNumber: string, duplicate = false): SaleAnswer {
  return {
    ok: true,
    status: duplicate ? 200 : 201,
    data: { sale: { id: `sale-${billNumber}`, billNumber, totalMinor: 10000, completedAt: "2026-12-25T10:00:00.000Z" }, duplicate },
    correlationId: "cid",
  };
}

const network: SaleAnswer = { ok: false, kind: "network" };
const priceChanged: SaleAnswer = {
  ok: false,
  kind: "api",
  status: 409,
  code: "price_mismatch",
  message: "An item's price changed while the bill was open.",
  correlationId: "cid",
};

async function seeded(keys: string[]) {
  const storage = memoryQueueStorage();
  let t = 1_000;
  for (const key of keys) await enqueueBill(storage, newQueuedBill(request(key), SLIP, (t += 1_000)));
  return storage;
}

describe("what may be taken offline", () => {
  it("allows cash, and UPI with a typed reference", () => {
    expect(offlineEligibility({ payment: { method: "CASH" } })).toEqual({ ok: true });
    expect(offlineEligibility({ payment: { method: "UPI", reference: "UTR123456" } })).toEqual({ ok: true });
    expect(
      offlineEligibility({ payments: [{ method: "CASH", amountMinor: 500 }, { method: "UPI", amountMinor: 500, reference: "U1" }] }),
    ).toEqual({ ok: true });
  });

  it("refuses UPI without a reference, and card", () => {
    const upi = offlineEligibility({ payment: { method: "UPI" } });
    expect(upi.ok).toBe(false);
    expect(!upi.ok && upi.reason).toMatch(/reference/i);
    const blankUpi = offlineEligibility({ payment: { method: "UPI", reference: "   " } });
    expect(blankUpi.ok).toBe(false);
    const card = offlineEligibility({ payment: { method: "CARD" } });
    expect(!card.ok && card.reason).toMatch(/card/i);
    const splitWithCard = offlineEligibility({
      payments: [{ method: "CASH", amountMinor: 500 }, { method: "CARD", amountMinor: 500 }],
    });
    expect(splitWithCard.ok).toBe(false);
  });

  it("refuses udhar, PIN approvals and every live-balance tender with a clear reason", () => {
    const udhar = offlineEligibility({ onAccountMinor: 5000, payment: { method: "CASH", amountMinor: 100 } });
    expect(!udhar.ok && udhar.reason).toMatch(/udhar/i);
    const allUdhar = offlineEligibility({ onAccountMinor: 5000 });
    expect(allUdhar.ok).toBe(false);
    const pin = offlineEligibility({ payment: { method: "CASH" }, discountApproval: { approverUserId: "m", pin: "1234" } });
    expect(!pin.ok && pin.reason).toMatch(/PIN/);
    for (const tender of ["gift card", "advance", "store credit", "loyalty points"] as const) {
      const result = offlineEligibility({ payment: { method: "CASH" } }, { liveBalanceTenders: [tender] });
      expect(result.ok).toBe(false);
      expect(!result.ok && result.reason).toContain(tender);
    }
  });
});

describe("queueing a bill", () => {
  it("stores the exact request under its key, pending, with no bill number", async () => {
    const storage = memoryQueueStorage();
    const req = request("bill-0f9a12c0-1111-4222-8333-444455556666");
    await enqueueBill(storage, newQueuedBill(req, SLIP, 5_000));
    const [bill] = storage.dump();
    expect(bill?.status).toBe("pending");
    expect(bill?.request).toEqual(req);
    expect(bill?.sale).toBeNull();
    expect(JSON.stringify(bill)).not.toMatch(/billNumber/);
  });

  it("a second enqueue under the same key keeps the first bill untouched", async () => {
    const storage = memoryQueueStorage();
    await enqueueBill(storage, newQueuedBill(request("k-1"), SLIP, 1_000));
    await enqueueBill(storage, newQueuedBill(request("k-1", { payment: { method: "UPI", reference: "X" } }), SLIP, 9_000));
    const rows = storage.dump();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.createdAt).toBe(1_000);
    expect(rows[0]?.request.payment).toEqual({ method: "CASH" });
  });

  it("gives a short slip reference that is not a bill number", () => {
    expect(slipReference("bill-0f9a12c0-1111-4222-8333-444455556666")).toBe("0F9A12C0");
  });
});

describe("replay", () => {
  it("sends oldest first, each with its own unchanged request, and stores the server's bill number", async () => {
    const storage = await seeded(["k-old", "k-new"]);
    const sent: OfflineSaleRequest[] = [];
    const send = vi.fn(async (req: OfflineSaleRequest) => {
      sent.push(req);
      return ok(req.idempotencyKey === "k-old" ? "B-0007" : "B-0008");
    });
    const summary = await replayQueue({ storage, send, now: () => 50_000 });
    expect(summary).toEqual({ synced: 2, failed: 0, stopped: false });
    expect(sent.map((r) => r.idempotencyKey)).toEqual(["k-old", "k-new"]);
    expect(sent[0]).toEqual(request("k-old"));
    const old = await storage.get("k-old");
    expect(old?.status).toBe("synced");
    expect(old?.sale?.billNumber).toBe("B-0007");
    expect(old?.syncedAt).toBe(50_000);
  });

  it("a duplicate answer (the first attempt had landed) is a success with the original bill", async () => {
    const storage = await seeded(["k-1"]);
    await replayQueue({ storage, send: async () => ok("B-0003", true), now: () => 9 });
    const bill = await storage.get("k-1");
    expect(bill?.status).toBe("synced");
    expect(bill?.sale).toMatchObject({ billNumber: "B-0003", duplicate: true });
  });

  it("a business rejection keeps the bill as failed with the reason, and the rest still go", async () => {
    const storage = await seeded(["k-1", "k-2"]);
    const send = vi.fn(async (req: OfflineSaleRequest) => (req.idempotencyKey === "k-1" ? priceChanged : ok("B-0010")));
    const summary = await replayQueue({ storage, send, now: () => 9 });
    expect(summary).toEqual({ synced: 1, failed: 1, stopped: false });
    const refused = await storage.get("k-1");
    expect(refused?.status).toBe("failed");
    expect(refused?.lastError).toEqual({
      code: "price_mismatch",
      message: "An item's price changed while the bill was open.",
      status: 409,
    });
    expect(storage.dump()).toHaveLength(2);
    // Failed bills are not replayed automatically; only a person's retry sends them again.
    send.mockClear();
    await replayQueue({ storage, send, now: () => 10, force: true });
    expect(send).not.toHaveBeenCalled();
  });

  it("no answer stops the run, keeps the bill pending and backs off", async () => {
    const storage = await seeded(["k-1", "k-2"]);
    const send = vi.fn(async () => network);
    const summary = await replayQueue({ storage, send, now: () => 100_000 });
    expect(summary.stopped).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    const first = await storage.get("k-1");
    expect(first?.status).toBe("pending");
    expect(first?.attempts).toBe(1);
    expect(first?.nextAttemptAt).toBe(100_000 + replayBackoffMs(1));

    // Before the backoff passes, the periodic replay leaves the queue alone…
    send.mockClear();
    await replayQueue({ storage, send, now: () => 101_000 });
    expect(send).not.toHaveBeenCalled();
    // …but coming back online (force) sends at once.
    await replayQueue({ storage, send: async () => ok("B-1"), now: () => 101_000, force: true });
    expect((await storage.get("k-1"))?.status).toBe("synced");
    expect((await storage.get("k-2"))?.status).toBe("synced");
  });

  it("a thrown send counts as no answer, never as a refusal", async () => {
    const storage = await seeded(["k-1"]);
    await replayQueue({
      storage,
      send: async () => {
        throw new TypeError("Failed to fetch");
      },
      now: () => 1,
    });
    expect((await storage.get("k-1"))?.status).toBe("pending");
  });

  it("server trouble (5xx, 429) retries later; a sign-out stops without failing the bill", async () => {
    expect(classifyReplay({ ok: false, kind: "api", status: 503, code: "service_unavailable", message: "x", correlationId: null }).kind).toBe(
      "retry_later",
    );
    expect(classifyReplay({ ok: false, kind: "api", status: 429, code: "rate_limited", message: "x", correlationId: null }).kind).toBe(
      "retry_later",
    );
    expect(classifyReplay({ ok: false, kind: "timeout" }).kind).toBe("retry_later");
    const storage = await seeded(["k-1"]);
    await replayQueue({
      storage,
      send: async () => ({ ok: false, kind: "api", status: 401, code: "unauthorized", message: "x", correlationId: null }),
      now: () => 1,
    });
    const bill = await storage.get("k-1");
    expect(bill?.status).toBe("pending");
    expect(bill?.lastError?.message).toMatch(/sign in/i);
  });

  it("retry puts a failed bill back to pending; synced bills cannot be retried", async () => {
    const storage = await seeded(["k-1"]);
    await replayQueue({ storage, send: async () => priceChanged, now: () => 1 });
    expect(await markForRetry(storage, "k-1")).toBe(true);
    expect((await storage.get("k-1"))?.status).toBe("pending");
    await replayQueue({ storage, send: async () => ok("B-2"), now: () => 2, force: true });
    expect(await markForRetry(storage, "k-1")).toBe(false);
  });

  it("counts unsent bills and forgets only old synced ones", async () => {
    const storage = await seeded(["k-1", "k-2", "k-3"]);
    await replayQueue({
      storage,
      send: async (req) => (req.idempotencyKey === "k-1" ? ok("B-1") : req.idempotencyKey === "k-2" ? priceChanged : network),
      now: () => 1_000,
    });
    expect(queueCounts(storage.dump())).toEqual({ pending: 1, failed: 1, synced: 1, unsent: 2 });
    const day = 24 * 60 * 60_000;
    expect(await pruneSynced(storage, 1_000 + 8 * day)).toBe(1);
    expect(queueCounts(storage.dump())).toEqual({ pending: 1, failed: 1, synced: 0, unsent: 2 });
  });
});

describe("the completion machine and a queued bill", () => {
  it("accepts a queued bill only while a sale is being sent or is unconfirmed", async () => {
    const bill = newQueuedBill(request("k-1"), SLIP, 1);
    expect(completionReducer({ phase: "idle" }, { type: "queued", bill }).phase).toBe("idle");
    expect(completionReducer({ phase: "submitting", attempt: 1 }, { type: "queued", bill })).toEqual({ phase: "queued", bill });
    expect(completionReducer({ phase: "reconciling", attempt: 3 }, { type: "queued", bill }).phase).toBe("queued");
    // A new bill starts from a queued one, like from a completed one.
    expect(completionReducer({ phase: "queued", bill }, { type: "reset" })).toEqual({ phase: "idle" });
    // And a queued bill is not resubmitted by a stray F9.
    expect(completionReducer({ phase: "queued", bill }, { type: "submit" }).phase).toBe("queued");
  });
});

describe("a refused bill sent at the price paid on a manager's PIN (owner D-13)", () => {
  const approval = { approverUserId: "u-manager", pin: "2468" };
  const refusedApproval: SaleAnswer = {
    ok: false,
    kind: "api",
    status: 403,
    code: "price_approval_refused",
    message: "Wrong PIN. 4 tries left before it locks.",
    correlationId: "cid",
  };

  async function refused() {
    const storage = await seeded(["bill-aaaa0001"]);
    await replayQueue({ storage, send: async () => priceChanged, now: () => 5_000 });
    return storage;
  }

  it("is offered only for a changed price or a withdrawn item", async () => {
    const storage = await refused();
    const [bill] = await storage.getAll();
    expect(needsPriceApproval(bill!)).toBe(true);
    expect(needsPriceApproval({ ...bill!, lastError: { code: "invalid_session", message: "x", status: 409 } })).toBe(false);
    expect(needsPriceApproval({ ...bill!, status: "pending" })).toBe(false);
  });

  it("sends the unchanged request with the approval once, and never stores the PIN", async () => {
    const storage = await refused();
    const send = vi.fn(async () => ok("LR-0042"));
    const outcome = await sendWithPriceApproval({ storage, send, now: () => 9_000, idempotencyKey: "bill-aaaa0001", approval });
    expect(outcome.kind).toBe("synced");
    expect(send).toHaveBeenCalledWith({ ...request("bill-aaaa0001"), priceApproval: approval });
    const [bill] = await storage.getAll();
    expect(bill!.status).toBe("synced");
    expect(bill!.sale?.billNumber).toBe("LR-0042");
    expect(JSON.stringify(storage.dump())).not.toContain("2468");
  });

  it("keeps the bill waiting for approval after a wrong PIN, and records any other refusal", async () => {
    const storage = await refused();
    const wrong = await sendWithPriceApproval({ storage, send: async () => refusedApproval, now: () => 9_000, idempotencyKey: "bill-aaaa0001", approval });
    expect(wrong.kind).toBe("rejected");
    let [bill] = await storage.getAll();
    expect(bill!.lastError?.code).toBe("price_mismatch");
    expect(needsPriceApproval(bill!)).toBe(true);

    const other: SaleAnswer = { ...refusedApproval, status: 409, code: "invalid_session", message: "That shift is closed." };
    await sendWithPriceApproval({ storage, send: async () => other, now: () => 9_500, idempotencyKey: "bill-aaaa0001", approval });
    [bill] = await storage.getAll();
    expect(bill!.status).toBe("failed");
    expect(bill!.lastError?.code).toBe("invalid_session");
  });

  it("does nothing for a bill that is not refused", async () => {
    const storage = await seeded(["bill-aaaa0002"]);
    const send = vi.fn(async () => ok("LR-0043"));
    expect((await sendWithPriceApproval({ storage, send, now: () => 9_000, idempotencyKey: "bill-aaaa0002", approval })).kind).toBe("not_found");
    expect(send).not.toHaveBeenCalled();
  });
});
