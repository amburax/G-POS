import { describe, it, expect, beforeEach } from "vitest";
import { randomUUID } from "node:crypto";
import { db, resetDatabase, seedTwoTenants, seedCommerce, IDS, COMMERCE_IDS } from "./db";
import { openTestTill } from "./till";
import { createUom } from "@/server/uom/uomService";
import { hashPassword } from "@/server/identity/password";
import { applyChannelOrderEvent, receiveChannelReturn, type ChannelOrderLine } from "@/server/commerce/channelOrders";
import { syncFlipkartInventory } from "@/server/commerce/flipkart";
import { createSale } from "@/server/sales/saleService";
import { closePosSession } from "@/server/pos/posSessionService";
import { closeAndCount, getRegister } from "@/server/pos/cashRegister";

/**
 * Owner decisions of 2026-12-26, end to end against the test database:
 * - D-11: a Flipkart sale keeps both numbers, the G-POS bill number and Flipkart's invoice number.
 * - D-12: the stock pushed to Flipkart is the linked store's or every store's, per channel.
 * - D-15: a Flipkart sale is billed at Flipkart's price or the G-POS price, per channel.
 * - D-16: a Flipkart sale is paid by the marketplace method, never counted in a till's shift.
 * - D-17: cancelled after dispatch, the order waits for its parcel; receiving it returns the sale.
 * - D-13: a refused offline bill is sent at the price paid on a manager's PIN.
 * - D-14: a shift can't close with offline bills unsent unless a manager approves.
 */

const V = COMMERCE_IDS.variantA1; // catalogue price 100_000, 10 on hand in store A
const PIN = "2468";
const owner = { tenantId: IDS.tenantA, userId: IDS.ownerA, tenantRole: "OWNER" as const, membershipRole: "OWNER" };
const FK_PRICE = 89_900;

let channelId = "";
const channel = () => ({ id: channelId, tenantId: IDS.tenantA, storeId: IDS.storeA });
const lines: ChannelOrderLine[] = [{ sellerSku: "FK-A1", quantity: 1, priceMinor: FK_PRICE }];
const onHand = async (storeId: string = IDS.storeA) =>
  (await db.stockLevel.findFirstOrThrow({ where: { storeId, variantId: V } })).quantity;

async function order(externalOrderId: string, event: "created" | "dispatched" | "cancelled" | "returned", invoice?: string) {
  return applyChannelOrderEvent({
    channel: channel(),
    externalOrderId,
    event,
    loadLines: async () => ({ lines, buyer: { city: "Pune" } }),
    externalInvoiceNumber: invoice ?? null,
  });
}

async function setChannel(data: { priceSource?: "GPOS" | "MARKETPLACE"; stockScope?: "LINKED_STORE" | "ALL_STORES" }) {
  await db.commerceChannel.update({ where: { id: channelId }, data });
}

beforeEach(async () => {
  await resetDatabase();
  await seedTwoTenants();
  await seedCommerce();
  const uom = await createUom({ actor: owner, code: "PCS", name: "Pieces", correlationId: "d11" });
  if (uom.status !== "ok") throw new Error(`uom setup failed: ${uom.status}`);
  const ch = await db.commerceChannel.create({
    data: { tenantId: IDS.tenantA, platform: "FLIPKART", name: "Flipkart", sellerId: "seller-1", appId: "app", storeId: IDS.storeA },
  });
  channelId = ch.id;
  await db.channelListing.create({ data: { tenantId: IDS.tenantA, channelId, variantId: V, sellerSku: "FK-A1", status: "ACTIVE" } });
  await db.user.update({ where: { id: IDS.ownerA }, data: { approvalPinHash: await hashPassword(PIN) } });
});

describe("Flipkart sales (D-11, D-15, D-16)", () => {
  it("keeps both numbers and bills at Flipkart's price on the marketplace method when the channel says so", async () => {
    await setChannel({ priceSource: "MARKETPLACE" });
    expect((await order("OD-1", "created")).status).toBe("reserved");
    const r = await order("OD-1", "dispatched", "FKINV-0001");
    expect(r.status).toBe("dispatched");

    const co = await db.channelOrder.findFirstOrThrow({ where: { externalOrderId: "OD-1" } });
    expect(co.externalInvoiceNumber).toBe("FKINV-0001");
    const sale = await db.sale.findUniqueOrThrow({ where: { id: co.saleId! }, include: { items: true, payments: true } });
    expect(sale.billNumber).toBeTruthy(); // the G-POS number, numbered as usual
    expect(sale.items[0]!.unitPriceMinor).toBe(FK_PRICE);
    expect(sale.payments.map((p) => [p.method, p.amountMinor])).toEqual([["MARKETPLACE", sale.totalMinor]]);
    expect(sale.posSessionId).toBeNull();
  });

  it("bills at the G-POS price when the channel says so, still on the marketplace method", async () => {
    await setChannel({ priceSource: "GPOS" });
    const r = await order("OD-2", "dispatched");
    expect(r.status).toBe("dispatched");
    const co = await db.channelOrder.findFirstOrThrow({ where: { externalOrderId: "OD-2" } });
    expect(co.externalInvoiceNumber).toBeNull();
    const sale = await db.sale.findUniqueOrThrow({ where: { id: co.saleId! }, include: { items: true, payments: true } });
    expect(sale.items[0]!.unitPriceMinor).toBe(100_000);
    expect(sale.payments[0]!.method).toBe("MARKETPLACE");
  });

  it("stores Flipkart's invoice number when a later event brings it", async () => {
    await order("OD-3", "created");
    await order("OD-3", "dispatched");
    await order("OD-3", "dispatched", "FKINV-0003");
    expect((await db.channelOrder.findFirstOrThrow({ where: { externalOrderId: "OD-3" } })).externalInvoiceNumber).toBe("FKINV-0003");
  });

  it("never counts a Flipkart sale in the seller's open shift", async () => {
    const till = await openTestTill({ tenantId: IDS.tenantA, storeId: IDS.storeA, cashierUserId: IDS.ownerA });
    expect((await order("OD-4", "dispatched")).status).toBe("dispatched");
    const reg = await getRegister({ tenantId: IDS.tenantA, sessionId: till });
    expect(reg?.taken).toEqual({ CASH: 0, UPI: 0, CARD: 0 });
    expect(reg?.sellers ?? []).toEqual([]);
  });
});

describe("Cancelled or returned after dispatch (D-17)", () => {
  it("waits for the parcel, then returns the sale in full once received, and only once", async () => {
    await order("OD-5", "created");
    await order("OD-5", "dispatched");
    expect(await onHand()).toBe(9);

    expect((await order("OD-5", "cancelled")).status).toBe("return_pending");
    expect(await onHand()).toBe(9); // nothing moves before the parcel is back
    const pending = await db.channelOrder.findFirstOrThrow({ where: { externalOrderId: "OD-5" } });
    expect(pending.status).toBe("RETURN_PENDING");
    expect((await order("OD-5", "cancelled")).status).toBe("unchanged");

    const got = await receiveChannelReturn({ tenantId: IDS.tenantA, channelOrderId: pending.id, actor: { userId: IDS.ownerA, tenantRole: "OWNER", membershipRole: null } });
    expect(got.status).toBe("returned");
    expect(await onHand()).toBe(10);
    const done = await db.channelOrder.findFirstOrThrow({ where: { id: pending.id } });
    expect(done.status).toBe("RETURNED");
    const sale = await db.sale.findUniqueOrThrow({ where: { id: done.saleId! } });
    const ret = await db.saleReturn.findUniqueOrThrow({ where: { id: done.saleReturnId! }, include: { payments: true } });
    expect(ret.totalRefundMinor).toBe(sale.totalMinor);
    expect(ret.payments.map((p) => [p.method, p.amountMinor])).toEqual([["MARKETPLACE", sale.totalMinor]]);

    const again = await receiveChannelReturn({ tenantId: IDS.tenantA, channelOrderId: pending.id, actor: { userId: IDS.ownerA, tenantRole: "OWNER", membershipRole: null } });
    expect(again).toMatchObject({ status: "returned", duplicate: true });
    expect(await onHand()).toBe(10);
    expect(await db.saleReturn.count({ where: { originalSaleId: sale.id } })).toBe(1);
  });

  it("treats a Flipkart return event the same way, and ignores one for an order not yet dispatched", async () => {
    await order("OD-6", "created");
    expect((await order("OD-6", "returned")).status).toBe("unchanged");
    await order("OD-6", "dispatched");
    expect((await order("OD-6", "returned")).status).toBe("return_pending");
  });

  it("refuses to receive an order that is not waiting for its parcel, and staff who can't authorise returns", async () => {
    await order("OD-7", "dispatched");
    const co = await db.channelOrder.findFirstOrThrow({ where: { externalOrderId: "OD-7" } });
    expect((await receiveChannelReturn({ tenantId: IDS.tenantA, channelOrderId: co.id, actor: { userId: IDS.ownerA, tenantRole: "OWNER", membershipRole: null } })).status).toBe("error");
    expect((await receiveChannelReturn({ tenantId: IDS.tenantB, channelOrderId: co.id, actor: { userId: IDS.ownerB, tenantRole: "OWNER", membershipRole: null } })).status).toBe("not_found");
    await order("OD-7", "cancelled");
    expect((await receiveChannelReturn({ tenantId: IDS.tenantA, channelOrderId: co.id, actor: { userId: IDS.staffA, tenantRole: "STAFF", membershipRole: "CASHIER" } })).status).toBe("error");
    expect(await onHand()).toBe(9);
  });
});

describe("Stock pushed to Flipkart (D-12)", () => {
  it("counts only the linked store, or every store, as the channel says", async () => {
    const store2 = await db.store.create({
      data: { tenantId: IDS.tenantA, name: "Second", code: "ST-2", currency: "INR", addressLine: "2 St", city: "Pune", state: "MH" },
    });
    await db.stockLevel.create({ data: { tenantId: IDS.tenantA, storeId: store2.id, variantId: V, quantity: 5 } });
    const pushed = async () => (await db.channelListing.findFirstOrThrow({ where: { channelId } })).lastSyncedStock;

    await setChannel({ stockScope: "LINKED_STORE" });
    expect(await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId })).toMatchObject({ status: "ok" });
    expect(await pushed()).toBe(10);

    await setChannel({ stockScope: "ALL_STORES" });
    await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId });
    expect(await pushed()).toBe(15);
  });
});

describe("Refused offline bill sent at the price paid (D-13)", () => {
  const sell = (opts: { key: string; price: number; approval?: { approverUserId: string; pin: string } }) =>
    createSale({
      tenantId: IDS.tenantA,
      storeId: IDS.storeA,
      cashierUserId: IDS.ownerA,
      idempotencyKey: opts.key,
      lines: [{ variantId: V, quantity: 1, unitPriceMinor: opts.price }],
      payment: { method: "CASH" },
      priceApproval: opts.approval ?? null,
      correlationId: randomUUID(),
    });

  it("is refused without approval, refused on a wrong PIN, and billed at the paid price on the right one", async () => {
    expect((await sell({ key: "offline-bill-0001", price: 90_000 })).status).toBe("price_mismatch");
    const wrong = await sell({ key: "offline-bill-0001", price: 90_000, approval: { approverUserId: IDS.ownerA, pin: "1111" } });
    expect(wrong.status).toBe("price_approval_refused");
    const ok = await sell({ key: "offline-bill-0001", price: 90_000, approval: { approverUserId: IDS.ownerA, pin: PIN } });
    expect(ok.status).toBe("ok");
    if (ok.status !== "ok") return;
    const items = await db.saleItem.findMany({ where: { saleId: ok.sale.id } });
    expect(items[0]!.unitPriceMinor).toBe(90_000);
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: "SaleCompleted", tenantId: IDS.tenantA }, orderBy: { createdAt: "desc" } });
    expect(audit.metadata).toMatchObject({ pricesApprovedByUserId: IDS.ownerA, priceOverrides: [{ variantId: V, sentPriceMinor: 90_000, catalogPriceMinor: 100_000 }] });
  });

  it("bills a withdrawn item only with approval, and a staff member's PIN is not an approval", async () => {
    await db.productVariant.update({ where: { id: V }, data: { isActive: false } });
    expect((await sell({ key: "offline-bill-0002", price: 100_000 })).status).toBe("inactive_variant");
    expect((await sell({ key: "offline-bill-0002", price: 100_000, approval: { approverUserId: IDS.staffA, pin: PIN } })).status).toBe("price_approval_refused");
    expect((await sell({ key: "offline-bill-0002", price: 100_000, approval: { approverUserId: IDS.ownerA, pin: PIN } })).status).toBe("ok");
  });
});

describe("Closing a shift with offline bills unsent (D-14)", () => {
  it("blocks the quick close until a manager approves with their PIN, and records the override", async () => {
    const till = await openTestTill({ tenantId: IDS.tenantA, storeId: IDS.storeA, cashierUserId: IDS.ownerA });
    const close = (extra: { unsentOfflineBills?: number; queueOverride?: { approverUserId: string; pin: string } | null }) =>
      closePosSession({ actor: owner, sessionId: till, correlationId: randomUUID(), ...extra });

    const blocked = await close({ unsentOfflineBills: 2 });
    expect(blocked).toMatchObject({ status: "conflict" });
    expect(blocked.status === "conflict" && blocked.reason).toContain("2 offline bills");
    expect((await close({ unsentOfflineBills: 2, queueOverride: { approverUserId: IDS.ownerA, pin: "0000" } })).status).toBe("conflict");
    expect((await db.posSession.findUniqueOrThrow({ where: { id: till } })).closedAt).toBeNull();

    expect((await close({ unsentOfflineBills: 2, queueOverride: { approverUserId: IDS.ownerA, pin: PIN } })).status).toBe("ok");
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: "PosSessionClosed", tenantId: IDS.tenantA } });
    expect(audit.metadata).toMatchObject({ unsentOfflineBills: 2, queueOverrideApprovedByUserId: IDS.ownerA });
  });

  it("closes as before when nothing is queued, and blocks the counted close the same way", async () => {
    const till = await openTestTill({ tenantId: IDS.tenantA, storeId: IDS.storeA, cashierUserId: IDS.ownerA, floatMinor: 0 });
    const counted = { CASH: 0, UPI: 0, CARD: 0 };
    expect((await closeAndCount({ actor: owner, sessionId: till, counted, unsentOfflineBills: 1 })).status).toBe("conflict");
    expect((await closeAndCount({ actor: owner, sessionId: till, counted, unsentOfflineBills: 0 })).status).toBe("ok");
  });
});
