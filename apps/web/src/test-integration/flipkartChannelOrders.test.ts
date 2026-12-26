import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { db, resetDatabase, seedTwoTenants, seedCommerce, IDS, COMMERCE_IDS, SEEDED_STOCK } from "./db";
import { createUom } from "@/server/uom/uomService";
import { encryptSecret } from "@/server/commerce/crypto";
import { pullFlipkartOrders } from "@/server/commerce/flipkart";
import { findProjectionMismatches } from "@/server/inventory/stockLedger";
import { POST as webhook } from "@/app/api/v1/commerce/flipkart/webhook/route";

/**
 * MKT-04 / MKT-05 / MKT-06: Flipkart orders through the webhook and the order pull, with the
 * Flipkart HTTP API mocked. An order reserves stock (no stock write), a repeat creates nothing,
 * a cancellation releases the reservation, and a dispatch becomes exactly one Sale whose stock
 * leaves through the ledger.
 */

const WEBHOOK_URL = "https://pos.example.test/api/v1/commerce/flipkart/webhook";
const API = "https://fk.example.test/sellers";
const APP_ID = "fk-app-1";
const SECRET = "fk-app-secret";
const SKU = "FK-A1";
const V = COMMERCE_IDS.variantA1; // 10 on hand in store A
const ENV_KEYS = ["AI_KEY_ENCRYPTION_KEY", "COMMERCE_ENCRYPTION_KEY", "FLIPKART_WEBHOOK_URL", "FLIPKART_API_BASE"] as const;
const savedEnv: Record<string, string | undefined> = {};

let channelId = "";

/** The mocked Seller API: shipments by order id, and the three shipment searches. */
const fk = {
  orders: new Map<string, { sku: string; quantity: number }[]>(),
  search: { preDispatch: [] as string[], postDispatch: [] as string[], cancelled: [] as string[] },
  calls: 0,
};

function shipment(orderId: string) {
  return {
    shipmentId: `SH-${orderId}`,
    orderItems: (fk.orders.get(orderId) ?? []).map((l, i) => ({
      orderItemId: `${orderId}-${i}`,
      orderId,
      sku: l.sku,
      quantity: l.quantity,
      priceComponents: { sellingPrice: 899 },
    })),
    deliveryAddress: { firstName: "Asha", city: "Pune", state: "Maharashtra", pincode: "411001" },
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  fk.calls++;
  const url = new URL(String(input));
  if (!url.href.startsWith(API)) return json({ error: "unexpected host" }, 500);
  if (url.pathname.endsWith("/v3/shipments") && url.searchParams.get("orderIds")) {
    const id = url.searchParams.get("orderIds")!;
    return json({ shipments: fk.orders.has(id) ? [shipment(id)] : [] });
  }
  if (url.pathname.endsWith("/v3/shipments/filter/") && init?.method === "POST") {
    const type = JSON.parse(String(init.body)).filter.type as keyof typeof fk.search;
    return json({ hasMore: false, shipments: (fk.search[type] ?? []).map(shipment) });
  }
  return json({ error: "not found" }, 404);
}

function signed(payload: unknown, opts: { secret?: string } = {}) {
  const now = new Date();
  const epochSec = Math.floor(Date.parse(now.toUTCString()) / 1000);
  const sig = createHash("sha1").update(`${epochSec}${WEBHOOK_URL}POST${opts.secret ?? SECRET}`).digest("hex");
  return new NextRequest("http://localhost/api/v1/commerce/flipkart/webhook", {
    method: "POST",
    headers: {
      "x-authorization": `FKLOGIN ${Buffer.from(`${APP_ID}:${sig}`).toString("base64")}`,
      "x-date": now.toUTCString(),
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

async function send(payload: unknown) {
  const res = await webhook(signed(payload));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const onHand = async () => (await db.stockLevel.findFirstOrThrow({ where: { storeId: IDS.storeA, variantId: V } })).quantity;
const reservations = () => db.stockReservation.findMany({ where: { tenantId: IDS.tenantA, variantId: V } });
const channelOrder = (externalOrderId: string) =>
  db.channelOrder.findUniqueOrThrow({ where: { tenantId_channelId_externalOrderId: { tenantId: IDS.tenantA, channelId, externalOrderId } } });

beforeEach(async () => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  process.env.AI_KEY_ENCRYPTION_KEY = "integration-test-key-0123456789-abcdefghij";
  delete process.env.COMMERCE_ENCRYPTION_KEY;
  process.env.FLIPKART_WEBHOOK_URL = WEBHOOK_URL;
  process.env.FLIPKART_API_BASE = API;
  fk.orders.clear();
  fk.search = { preDispatch: [], postDispatch: [], cancelled: [] };
  fk.calls = 0;
  vi.stubGlobal("fetch", vi.fn(fakeFetch));

  await resetDatabase();
  await seedTwoTenants();
  await seedCommerce();
  const uom = await createUom({
    actor: { tenantId: IDS.tenantA, userId: IDS.ownerA, tenantRole: "OWNER", membershipRole: "OWNER" },
    code: "PCS",
    name: "Pieces",
    correlationId: "fk-test",
  });
  if (uom.status !== "ok") throw new Error(`uom setup failed: ${uom.status}`);
  const channel = await db.commerceChannel.create({
    data: {
      tenantId: IDS.tenantA,
      platform: "FLIPKART",
      name: "Flipkart test",
      sellerId: "seller-1",
      appId: APP_ID,
      appSecretCipher: encryptSecret(SECRET),
      accessTokenCipher: encryptSecret("fk-access-token"),
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      storeId: IDS.storeA,
    },
  });
  channelId = channel.id;
  await db.channelListing.create({ data: { tenantId: IDS.tenantA, channelId, variantId: V, sellerSku: SKU, externalListingId: "FSN-A1", status: "ACTIVE" } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("Flipkart webhook", () => {
  it("keeps the signature check: a wrong signature is refused and writes nothing", async () => {
    fk.orders.set("OD1", [{ sku: SKU, quantity: 2 }]);
    const res = await webhook(signed({ eventType: "ORDER_CREATED", orderId: "OD1" }, { secret: "not-the-secret" }));
    expect(res.status).toBe(401);
    expect(await db.channelOrder.count()).toBe(0);
    expect(fk.calls).toBe(0);
  });

  it("an order reserves its stock through the reservation ledger and writes no stock", async () => {
    fk.orders.set("OD1", [{ sku: SKU, quantity: 2 }]);
    const r = await send({ eventType: "ORDER_CREATED", orderId: "OD1" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, status: "reserved" });

    const co = await channelOrder("OD1");
    expect(co.status).toBe("RESERVED");
    const res = await reservations();
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ source: "ORDER", sourceId: co.orderId, quantity: 2, status: "ACTIVE" });
    expect((await db.order.findUniqueOrThrow({ where: { id: co.orderId } })).status).toBe("RESERVED");
    expect(await onHand()).toBe(SEEDED_STOCK.variantA1);
    expect(await db.stockMovement.count({ where: { variantId: V } })).toBe(1); // the opening balance only
  });

  it("the same order delivered twice, in turn or at once, creates one order and one reservation", async () => {
    fk.orders.set("OD1", [{ sku: SKU, quantity: 2 }]);
    await send({ eventType: "ORDER_CREATED", orderId: "OD1" });
    const again = await send({ eventType: "ORDER_CREATED", orderId: "OD1" });
    expect(again.body).toMatchObject({ ok: true, status: "already_processed" });

    fk.orders.set("OD2", [{ sku: SKU, quantity: 1 }]);
    const both = await Promise.all([send({ eventType: "ORDER_CREATED", orderId: "OD2" }), send({ eventType: "ORDER_CREATED", orderId: "OD2" })]);
    expect(both.map((b) => b.status)).toEqual([200, 200]);

    expect(await db.channelOrder.count()).toBe(2);
    expect(await db.order.count({ where: { tenantId: IDS.tenantA } })).toBe(2);
    expect((await reservations()).filter((r) => r.status === "ACTIVE")).toHaveLength(2);
  });

  it("a cancellation releases the reservation and cancels the order", async () => {
    fk.orders.set("OD1", [{ sku: SKU, quantity: 2 }]);
    await send({ eventType: "ORDER_CREATED", orderId: "OD1" });
    const r = await send({ eventType: "ORDER_CANCELLED", orderId: "OD1" });
    expect(r.body).toMatchObject({ ok: true, status: "cancelled" });

    const co = await channelOrder("OD1");
    expect(co.status).toBe("CANCELLED");
    expect((await reservations()).map((x) => x.status)).toEqual(["RELEASED"]);
    expect((await db.order.findUniqueOrThrow({ where: { id: co.orderId } })).status).toBe("CANCELLED");
    expect(await onHand()).toBe(SEEDED_STOCK.variantA1);
  });

  it("dispatch creates one sale with a SALE movement (unitCostMinor null); a replay creates nothing", async () => {
    fk.orders.set("OD1", [{ sku: SKU, quantity: 2 }]);
    await send({ eventType: "ORDER_CREATED", orderId: "OD1" });
    const r = await send({ eventType: "SHIPMENT_DISPATCHED", orderId: "OD1" });
    expect(r.body).toMatchObject({ ok: true, status: "dispatched" });

    const co = await channelOrder("OD1");
    expect(co.status).toBe("DISPATCHED");
    const sales = await db.sale.findMany({ where: { tenantId: IDS.tenantA }, include: { items: true, payments: true } });
    expect(sales).toHaveLength(1);
    const sale = sales[0]!;
    expect(co.saleId).toBe(sale.id);
    expect(sale.posSessionId).toBeNull();
    expect(sale.items).toHaveLength(1);
    expect(sale.items[0]).toMatchObject({ variantId: V, quantity: 2 });
    expect(sale.payments).toHaveLength(1);
    expect(sale.payments[0]).toMatchObject({ method: "MARKETPLACE", reference: "Flipkart OD1", amountMinor: sale.totalMinor });

    const moves = await db.stockMovement.findMany({ where: { variantId: V, type: "SALE" } });
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ quantityDelta: -2, unitCostMinor: null, referenceId: sale.id });
    expect(await onHand()).toBe(SEEDED_STOCK.variantA1 - 2);
    expect((await reservations()).map((x) => x.status)).toEqual(["CONSUMED"]);
    expect((await db.order.findUniqueOrThrow({ where: { id: co.orderId } })).status).toBe("FULFILLED");

    const replay = await send({ eventType: "SHIPMENT_DISPATCHED", orderId: "OD1" });
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({ ok: true, status: "unchanged" });
    expect(await db.sale.count({ where: { tenantId: IDS.tenantA } })).toBe(1);
    expect(await db.stockMovement.count({ where: { variantId: V, type: "SALE" } })).toBe(1);
    expect(await onHand()).toBe(SEEDED_STOCK.variantA1 - 2);
    expect(await findProjectionMismatches(db, IDS.tenantA)).toEqual([]);
  });

  it("a dispatch for an order never received is received and sold in one go", async () => {
    fk.orders.set("OD9", [{ sku: SKU, quantity: 1 }]);
    const r = await send({ eventType: "SHIPMENT_DISPATCHED", orderId: "OD9" });
    expect(r.body).toMatchObject({ ok: true, status: "dispatched" });
    expect(await db.sale.count({ where: { tenantId: IDS.tenantA } })).toBe(1);
    expect((await reservations()).filter((x) => x.status === "ACTIVE")).toHaveLength(0);
    expect(await onHand()).toBe(SEEDED_STOCK.variantA1 - 1);
  });

  it("stock too short to cover an order: recorded as SHORT, nothing reserved", async () => {
    fk.orders.set("OD1", [{ sku: SKU, quantity: SEEDED_STOCK.variantA1 + 1 }]);
    const r = await send({ eventType: "ORDER_CREATED", orderId: "OD1" });
    expect(r.body).toMatchObject({ ok: true, status: "short" });
    expect((await channelOrder("OD1")).status).toBe("SHORT");
    expect(await reservations()).toHaveLength(0);
    expect(await onHand()).toBe(SEEDED_STOCK.variantA1);
  });

  it("an order Flipkart can't return lines for is refused for retry, not invented", async () => {
    const r = await send({ eventType: "ORDER_CREATED", orderId: "OD-UNKNOWN" });
    expect(r.status).toBe(503);
    expect(await db.channelOrder.count()).toBe(0);
    expect(await reservations()).toHaveLength(0);
  });
});

describe("pullFlipkartOrders", () => {
  const pull = () => pullFlipkartOrders({ tenantId: IDS.tenantA, channelId, actorUserId: IDS.ownerA });

  it("reserves new orders once, then turns a dispatched order into exactly one sale", async () => {
    fk.orders.set("OD7", [{ sku: SKU, quantity: 3 }]);
    fk.search.preDispatch = ["OD7"];
    expect(await pull()).toMatchObject({ status: "ok", ordersCount: 1, dispatched: 0 });
    expect(await pull()).toMatchObject({ status: "ok", ordersCount: 0, dispatched: 0 });
    expect(await db.channelOrder.count()).toBe(1);
    // The pull writes real order lines (the old nested create with tenantId failed at runtime).
    const pulled = await db.order.findUniqueOrThrow({ where: { id: (await channelOrder("OD7")).orderId }, include: { items: true } });
    expect(pulled.items).toHaveLength(1);
    expect(pulled.items[0]).toMatchObject({ tenantId: IDS.tenantA, variantId: V, quantity: 3, unitPriceMinor: 89_900, fulfilledQuantity: 0 });
    const active = (await reservations()).filter((r) => r.status === "ACTIVE");
    expect(active).toHaveLength(1);
    expect(active[0]!.quantity).toBe(3);
    expect(await onHand()).toBe(SEEDED_STOCK.variantA1);

    fk.search.preDispatch = [];
    fk.search.postDispatch = ["OD7"];
    expect(await pull()).toMatchObject({ status: "ok", dispatched: 1 });
    expect(await pull()).toMatchObject({ status: "ok", dispatched: 0 });
    expect(await db.sale.count({ where: { tenantId: IDS.tenantA } })).toBe(1);
    const moves = await db.stockMovement.findMany({ where: { variantId: V, type: "SALE" } });
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ quantityDelta: -3, unitCostMinor: null });
    expect(await onHand()).toBe(SEEDED_STOCK.variantA1 - 3);
    expect(await findProjectionMismatches(db, IDS.tenantA)).toEqual([]);
  });

  it("a cancelled order releases its reservation", async () => {
    fk.orders.set("OD8", [{ sku: SKU, quantity: 1 }]);
    fk.search.preDispatch = ["OD8"];
    await pull();
    fk.search.preDispatch = [];
    fk.search.cancelled = ["OD8"];
    expect(await pull()).toMatchObject({ status: "ok", cancelled: 1 });
    expect((await reservations()).map((r) => r.status)).toEqual(["RELEASED"]);
    expect((await channelOrder("OD8")).status).toBe("CANCELLED");
  });

  it("the webhook and the pull seeing the same order make one order", async () => {
    fk.orders.set("OD5", [{ sku: SKU, quantity: 1 }]);
    await send({ eventType: "ORDER_CREATED", orderId: "OD5" });
    fk.search.preDispatch = ["OD5"];
    expect(await pull()).toMatchObject({ status: "ok", ordersCount: 0 });
    expect(await db.channelOrder.count()).toBe(1);
    expect(await reservations()).toHaveLength(1);
  });
});
