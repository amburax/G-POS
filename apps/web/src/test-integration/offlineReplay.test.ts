import { beforeEach, describe, expect, it } from "vitest";
import { db, IDS, COMMERCE_IDS, resetDatabase, seedTwoTenants, seedCommerce } from "./db";
import { createSale } from "@/server/sales/saleService";
import {
  enqueueBill,
  memoryQueueStorage,
  newQueuedBill,
  replayQueue,
  type OfflineSaleRequest,
  type OfflineSlip,
  type SaleAnswer,
} from "@/client/pos/offlineQueue";

/**
 * OFF-03: the offline queue's replay against the real sale service and database.
 *
 * The replay engine from the till runs unchanged; only its `send` is pointed at `createSale`
 * instead of HTTP (the route adds nothing to idempotency: it forwards the key). What is proven
 * is what the queue relies on: a repeated key returns the original sale, once, whatever changed
 * since; and a refusal writes nothing.
 */

const SLIP: OfflineSlip = {
  storeName: "Store A",
  storeCode: "A-01",
  cashierName: "Owner A",
  customerName: null,
  lines: [{ name: "Shirt", quantity: 2, unitPriceMinor: 100_000, lineTotalMinor: 200_000 }],
  subtotalMinor: 190_476,
  taxMinor: 9_524,
  discountMinor: 0,
  totalMinor: 200_000,
  payments: [{ method: "CASH", amountMinor: 200_000, reference: null }],
};

function queuedRequest(key: string): OfflineSaleRequest {
  return {
    idempotencyKey: key,
    lines: [{ variantId: COMMERCE_IDS.variantA1, quantity: 2, unitPriceMinor: 100_000 }],
    customerId: null,
    posSessionId: null,
    payment: { method: "CASH" },
  };
}

/** The sale route's mapping, reduced to what the replay classifies on. */
async function sendToService(request: OfflineSaleRequest): Promise<SaleAnswer> {
  const result = await createSale({
    tenantId: IDS.tenantA,
    storeId: IDS.storeA,
    cashierUserId: IDS.ownerA,
    idempotencyKey: request.idempotencyKey,
    lines: request.lines,
    customerId: request.customerId ?? null,
    posSessionId: request.posSessionId ?? null,
    payment: request.payment as { method: "CASH" | "UPI" | "CARD"; reference?: string },
    correlationId: "offline-replay-test",
  });
  if (result.status === "ok") {
    return {
      ok: true,
      status: result.duplicate ? 200 : 201,
      data: {
        sale: {
          id: result.sale.id,
          billNumber: result.sale.billNumber,
          totalMinor: result.sale.totalMinor,
          completedAt: result.sale.completedAt.toISOString(),
        },
        duplicate: result.duplicate,
      },
      correlationId: null,
    };
  }
  return {
    ok: false,
    kind: "api",
    status: result.status === "price_mismatch" ? 409 : 400,
    code: result.status,
    message: result.status,
    correlationId: null,
  };
}

async function stockA1(): Promise<number | undefined> {
  const level = await db.stockLevel.findUnique({
    where: { storeId_variantId: { storeId: IDS.storeA, variantId: COMMERCE_IDS.variantA1 } },
  });
  return level?.quantity;
}

beforeEach(async () => {
  await resetDatabase();
  await seedTwoTenants();
  await seedCommerce();
});

describe("offline replay is idempotent", () => {
  it("a queued bill whose first attempt had landed replays to the original sale, once", async () => {
    const key = `bill-${crypto.randomUUID()}`;
    // The first attempt reached the server, but the answer was lost when the line dropped.
    const landed = await sendToService(queuedRequest(key));
    expect(landed.ok).toBe(true);
    if (!landed.ok) return;

    const storage = memoryQueueStorage();
    await enqueueBill(storage, newQueuedBill(queuedRequest(key), SLIP, Date.now()));
    // Even a price change since then must not matter: the sale is already a fact.
    await db.productVariant.update({
      where: { id_tenantId: { id: COMMERCE_IDS.variantA1, tenantId: IDS.tenantA } },
      data: { priceMinor: 120_000 },
    });

    const summary = await replayQueue({ storage, send: sendToService, now: Date.now });

    expect(summary).toEqual({ synced: 1, failed: 0, stopped: false });
    const [bill] = storage.dump();
    expect(bill?.status).toBe("synced");
    expect(bill?.sale?.duplicate).toBe(true);
    expect(bill?.sale?.id).toBe(landed.data.sale.id);
    expect(bill?.sale?.billNumber).toBe(landed.data.sale.billNumber);
    expect(await db.sale.count()).toBe(1);
    expect(await stockA1()).toBe(8);
    expect(await db.outboxEvent.count({ where: { eventType: "SaleCompleted" } })).toBe(1);

    // Replaying the same bill again (another tab, a retry) still changes nothing.
    await storage.put({ ...bill!, status: "pending" });
    await replayQueue({ storage, send: sendToService, now: Date.now, force: true });
    expect(await db.sale.count()).toBe(1);
    expect(storage.dump()[0]?.sale?.billNumber).toBe(landed.data.sale.billNumber);
  });

  it("bills that never landed are created oldest first, each with a server-issued bill number", async () => {
    const storage = memoryQueueStorage();
    const older = `bill-${crypto.randomUUID()}`;
    const newer = `bill-${crypto.randomUUID()}`;
    await enqueueBill(storage, newQueuedBill(queuedRequest(newer), SLIP, 2_000));
    await enqueueBill(storage, newQueuedBill(queuedRequest(older), SLIP, 1_000));

    const order: string[] = [];
    const summary = await replayQueue({
      storage,
      send: (request) => {
        order.push(request.idempotencyKey);
        return sendToService(request);
      },
      now: Date.now,
    });

    expect(summary.synced).toBe(2);
    expect(order).toEqual([older, newer]);
    const sales = await db.sale.findMany({ select: { idempotencyKey: true, billNumber: true } });
    expect(sales).toHaveLength(2);
    for (const bill of storage.dump()) {
      expect(bill.status).toBe("synced");
      expect(bill.sale?.duplicate).toBe(false);
      expect(sales.find((s) => s.idempotencyKey === bill.idempotencyKey)?.billNumber).toBe(bill.sale?.billNumber);
    }
    expect(await stockA1()).toBe(6);
  });

  it("a price changed before the bill landed refuses it; the bill stays failed and nothing is written", async () => {
    const storage = memoryQueueStorage();
    const key = `bill-${crypto.randomUUID()}`;
    await enqueueBill(storage, newQueuedBill(queuedRequest(key), SLIP, 1_000));
    await db.productVariant.update({
      where: { id_tenantId: { id: COMMERCE_IDS.variantA1, tenantId: IDS.tenantA } },
      data: { priceMinor: 120_000 },
    });

    const summary = await replayQueue({ storage, send: sendToService, now: Date.now });

    expect(summary).toEqual({ synced: 0, failed: 1, stopped: false });
    const [bill] = storage.dump();
    expect(bill?.status).toBe("failed");
    expect(bill?.lastError?.code).toBe("price_mismatch");
    expect(await db.sale.count()).toBe(0);
    expect(await stockA1()).toBe(10);
  });
});
