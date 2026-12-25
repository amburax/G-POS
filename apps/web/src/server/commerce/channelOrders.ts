import { randomUUID } from "node:crypto";
import { Prisma, type ChannelOrder, type CommerceChannel } from "@prisma/client";
import { db } from "@/server/db";
import { releaseSource, reserveLines, ReservationShortError } from "@/server/inventory/reservations";
import { createSale, type CreateSaleResult } from "@/server/sales/saleService";
import { decryptSecret, encryptSecret } from "./crypto";

/**
 * Marketplace orders, from receipt to sale (INV-RACE-01 / MKT-05, KI-3 / MKT-06).
 *
 * - Received: one ChannelOrder per channel + marketplace order id, an Order for the people who
 *   pack it, and its stock reserved through the reservation ledger. Nothing writes stock_levels.
 *   Stock that can't cover the order is recorded as SHORT with nothing reserved.
 * - Cancelled on the marketplace before dispatch: the reservation is released.
 * - Dispatched (owner D-02): the reservation is consumed and a Sale is created through createSale,
 *   which takes the stock out through the stock ledger. A replay finds the order already
 *   dispatched, and createSale's idempotency key would return the same sale regardless.
 *
 * The same event delivered twice, or seen by both the webhook and a pull, changes nothing the
 * second time: the ChannelOrder's unique key decides, and every step claims the row by status.
 */

export type ChannelOrderEvent = "created" | "cancelled" | "dispatched" | "ignored";

export interface ChannelOrderLine {
  sellerSku: string;
  quantity: number;
  /** Flipkart's selling price per unit, in paise. Recorded on the Order line only. */
  priceMinor: number;
}

export interface FlipkartBuyer {
  name?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
}

type ChannelRef = Pick<CommerceChannel, "id" | "tenantId" | "storeId">;

const MARKETPLACE_CUSTOMER = "Flipkart Marketplace Customer";
const MAX_LINE_QUANTITY = 1000;

/** What a Flipkart notification event or shipment state means for G-POS. */
export function classifyFlipkartEvent(raw: unknown): ChannelOrderEvent {
  if (raw === undefined || raw === null || raw === "") return "created";
  if (typeof raw !== "string") return "ignored";
  const e = raw.trim().toUpperCase().replace(/[^A-Z]+/g, "_");
  if (e.includes("CANCEL")) return "cancelled";
  if (e.includes("RETURN")) return "ignored";
  if (/(^|_)(DISPATCHED|SHIPPED|DELIVERED)$/.test(e)) return "dispatched";
  if (
    /(^|_)(CREATED|APPROVED|PACKED|READY_TO_DISPATCH|PACKING_IN_PROGRESS|FORM_FAILED)$/.test(e) ||
    e === "ORDER" ||
    e === "SHIPMENT"
  ) {
    return "created";
  }
  return "ignored";
}

/** One Flipkart shipment (Shipments API v3) as order id, lines and buyer. Malformed lines are dropped. */
export function parseFlipkartShipment(shipment: unknown): { externalOrderId: string | null; lines: ChannelOrderLine[]; buyer: FlipkartBuyer } {
  const s = (shipment ?? {}) as Record<string, any>;
  const items: any[] = Array.isArray(s.orderItems) ? s.orderItems : [];
  const rawId = items[0]?.orderId ?? s.orderId ?? s.shipmentId;
  const externalOrderId = typeof rawId === "string" && rawId.trim() ? rawId.trim().slice(0, 100) : null;
  const lines: ChannelOrderLine[] = [];
  for (const oi of items) {
    const sellerSku = String(oi?.sku ?? oi?.sellerSku ?? "").trim();
    const quantity = oi?.quantity === undefined ? 1 : Number(oi.quantity);
    if (!sellerSku || !Number.isInteger(quantity) || quantity <= 0 || quantity > MAX_LINE_QUANTITY) continue;
    const price = Number(oi?.priceComponents?.sellingPrice ?? 0);
    lines.push({ sellerSku, quantity, priceMinor: Number.isFinite(price) && price > 0 ? Math.round(price * 100) : 0 });
  }
  const a = (s.deliveryAddress ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 100) : null);
  return { externalOrderId, lines, buyer: { name: str(a.firstName), city: str(a.city), state: str(a.state), pincode: str(a.pincode) } };
}

export function flipkartApiBase() {
  return process.env.FLIPKART_API_BASE || "https://api.flipkart.net/sellers";
}

/**
 * A Seller API token: the stored one while it is valid, else a new one by client credentials
 * (appId + app secret), stored encrypted. Null when the channel can't authenticate.
 */
export async function getFlipkartAccessToken(
  channel: Pick<CommerceChannel, "id" | "appId" | "appSecretCipher" | "accessTokenCipher" | "tokenExpiresAt">,
): Promise<string | null> {
  if (channel.accessTokenCipher && (!channel.tokenExpiresAt || channel.tokenExpiresAt.getTime() > Date.now() + 60_000)) {
    const stored = decryptSecret(channel.accessTokenCipher);
    if (stored) return stored;
  }
  if (!channel.appSecretCipher) return null;
  const secret = decryptSecret(channel.appSecretCipher);
  if (!secret) return null;
  const url = process.env.FLIPKART_OAUTH_URL || "https://api.flipkart.net/oauth-service/oauth/token";
  const res = await fetch(`${url}?grant_type=client_credentials&scope=Seller_Api`, {
    headers: { Authorization: `Basic ${Buffer.from(`${channel.appId}:${secret}`).toString("base64")}` },
  });
  if (!res.ok) return null;
  const body = (await res.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null;
  if (typeof body?.access_token !== "string" || !body.access_token) return null;
  const expiresInSec = Number(body.expires_in) > 0 ? Number(body.expires_in) : 3600;
  try {
    await db.commerceChannel.update({
      where: { id: channel.id },
      data: { accessTokenCipher: encryptSecret(body.access_token), tokenExpiresAt: new Date(Date.now() + expiresInSec * 1000) },
    });
  } catch {
    // Not storing the token only costs another token request next time.
  }
  return body.access_token;
}

/** The order's lines and buyer from the Shipments API (the webhook is only a nudge). Null if unavailable. */
export async function fetchFlipkartOrder(
  channel: Parameters<typeof getFlipkartAccessToken>[0],
  externalOrderId: string,
): Promise<{ lines: ChannelOrderLine[]; buyer: FlipkartBuyer } | null> {
  const token = await getFlipkartAccessToken(channel);
  if (!token) return null;
  const res = await fetch(`${flipkartApiBase()}/v3/shipments?orderIds=${encodeURIComponent(externalOrderId)}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) return null;
  const body = (await res.json().catch(() => null)) as { shipments?: unknown[] } | null;
  const shipments = Array.isArray(body?.shipments) ? body!.shipments : [];
  const lines: ChannelOrderLine[] = [];
  let buyer: FlipkartBuyer = {};
  for (const s of shipments) {
    const parsed = parseFlipkartShipment(s);
    lines.push(...parsed.lines);
    if (!buyer.city) buyer = parsed.buyer;
  }
  return lines.length > 0 ? { lines, buyer } : null;
}

// ---------------------------------------------------------------------------------------------

interface Setup {
  storeId: string;
  ownerUserId: string;
  customerId: string;
  uom: { id: string; code: string };
}

async function resolveSetup(channel: ChannelRef): Promise<Setup | { error: string }> {
  const [store, owner, uom] = await Promise.all([
    channel.storeId
      ? db.store.findFirst({ where: { id: channel.storeId, tenantId: channel.tenantId }, select: { id: true } })
      : db.store.findFirst({ where: { tenantId: channel.tenantId, isDefault: true }, select: { id: true } }),
    db.user.findFirst({ where: { tenantId: channel.tenantId, tenantRole: "OWNER" }, orderBy: { createdAt: "asc" }, select: { id: true } }),
    db.uom.findFirst({ where: { tenantId: channel.tenantId }, orderBy: { createdAt: "asc" }, select: { id: true, code: true } }),
  ]);
  if (!store) return { error: "No store is set for this channel's orders." };
  if (!owner) return { error: "This business has no owner account to record marketplace orders under." };
  if (!uom) return { error: "Add a unit of measure before taking marketplace orders." };
  let customer = await db.customer.findFirst({ where: { tenantId: channel.tenantId, name: MARKETPLACE_CUSTOMER }, select: { id: true } });
  if (!customer) {
    // No phone: a made-up number could collide with a real customer's (phone is unique per tenant).
    customer = await db.customer.create({ data: { tenantId: channel.tenantId, name: MARKETPLACE_CUSTOMER, isActive: true }, select: { id: true } });
  }
  return { storeId: store.id, ownerUserId: owner.id, customerId: customer.id, uom };
}

type ReceiveResult =
  | { status: "reserved" | "short"; channelOrder: ChannelOrder; orderNumber: string }
  | { status: "duplicate"; channelOrder: ChannelOrder }
  | { status: "unmapped"; skus: string[] }
  | { status: "setup_error"; reason: string };

async function receiveChannelOrder(
  channel: ChannelRef,
  externalOrderId: string,
  lines: ChannelOrderLine[],
  buyer: FlipkartBuyer,
): Promise<ReceiveResult> {
  const key = { tenantId_channelId_externalOrderId: { tenantId: channel.tenantId, channelId: channel.id, externalOrderId } };
  const existing = await db.channelOrder.findUnique({ where: key });
  if (existing) return { status: "duplicate", channelOrder: existing };

  const setup = await resolveSetup(channel);
  if ("error" in setup) return { status: "setup_error", reason: setup.error };

  const listings = await db.channelListing.findMany({
    where: { tenantId: channel.tenantId, channelId: channel.id, status: { in: ["ACTIVE", "OUT_OF_STOCK"] } },
    include: { variant: { select: { id: true, sku: true, priceMinor: true } } },
  });
  const items: { variantId: string; quantity: number; unitPriceMinor: number; sku: string; label: string }[] = [];
  const unmapped: string[] = [];
  for (const line of lines) {
    const l = listings.find((x) => x.sellerSku === line.sellerSku || x.externalListingId === line.sellerSku || x.variant.sku === line.sellerSku);
    if (!l) {
      unmapped.push(line.sellerSku);
      continue;
    }
    items.push({
      variantId: l.variantId,
      quantity: line.quantity,
      unitPriceMinor: line.priceMinor || l.channelPriceMinor || l.variant.priceMinor,
      sku: l.variant.sku,
      label: `[Flipkart FSN: ${l.externalListingId || l.sellerSku}] SKU: ${l.variant.sku}`,
    });
  }
  if (items.length === 0) return { status: "unmapped", skus: unmapped };

  const need = new Map<string, number>();
  for (const i of items) need.set(i.variantId, (need.get(i.variantId) ?? 0) + i.quantity);

  const write = (reserve: boolean, shortNote: string | null) =>
    db.$transaction(async (tx) => {
      const seq = await tx.store.update({
        where: { id: setup.storeId },
        data: { nextOrderSeq: { increment: 1 } },
        select: { code: true, nextOrderSeq: true },
      });
      const orderNumber = `${seq.code}-FK-${String(seq.nextOrderSeq).padStart(6, "0")}`;
      const order = await tx.order.create({
        data: {
          tenantId: channel.tenantId,
          storeId: setup.storeId,
          orderNumber,
          customerId: setup.customerId,
          status: reserve ? "RESERVED" : "CONFIRMED",
          currency: "INR",
          subtotalMinor: items.reduce((s, i) => s + i.unitPriceMinor * i.quantity, 0),
          version: 1,
          idempotencyKey: `channel:${channel.id}:${externalOrderId}`,
          createdByUserId: setup.ownerUserId,
          confirmedAt: new Date(),
          addresses: {
            create: [
              {
                type: "SHIPPING",
                line1: "Flipkart Logistics",
                line2: `Marketplace order #${externalOrderId}`,
                city: buyer.city || "Not given",
                state: buyer.state || "Not given",
                postalCode: buyer.pincode || "000000",
                country: "India",
                contactName: buyer.name || "Flipkart Buyer",
              },
            ],
          },
        },
        select: { id: true, orderNumber: true },
      });
      // Lines as their own statement: tenantId is part of the line's composite keys, which Prisma
      // won't set in a nested create (the same trade orderService makes).
      await tx.orderItem.createMany({
        data: items.map((i) => ({
          tenantId: channel.tenantId,
          orderId: order.id,
          variantId: i.variantId,
          uomId: setup.uom.id,
          quantity: i.quantity,
          fulfilledQuantity: 0,
          unitPriceMinor: i.unitPriceMinor,
          lineTotalMinor: i.unitPriceMinor * i.quantity,
          skuSnapshot: i.sku,
          nameSnapshot: i.label,
          uomCodeSnapshot: setup.uom.code,
        })),
      });
      const channelOrder = await tx.channelOrder.create({
        data: {
          tenantId: channel.tenantId,
          channelId: channel.id,
          externalOrderId,
          orderId: order.id,
          status: reserve ? "RESERVED" : "SHORT",
          lastError: shortNote,
        },
      });
      if (reserve) {
        // Through the reservation ledger only: row lock first, then the availability count (INV-03).
        await reserveLines(tx, {
          tenantId: channel.tenantId,
          storeId: setup.storeId,
          source: "ORDER",
          sourceId: order.id,
          lines: [...need].map(([variantId, quantity]) => ({ variantId, quantity })),
          actorUserId: setup.ownerUserId,
          keyPrefix: `channel-order:${channelOrder.id}`,
        });
      }
      return { channelOrder, orderNumber: order.orderNumber };
    });

  const duplicateOf = async (err: unknown) => {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const winner = await db.channelOrder.findUnique({ where: key });
      if (winner) return { status: "duplicate" as const, channelOrder: winner };
    }
    throw err;
  };

  try {
    const done = await write(true, null);
    return { status: "reserved", ...done };
  } catch (err) {
    if (!(err instanceof ReservationShortError)) return duplicateOf(err);
    const sku = items.find((i) => i.variantId === err.variantId)?.sku ?? err.variantId;
    const note = `Stock short for ${sku}: only ${err.available} free, so nothing was reserved.`;
    try {
      const done = await write(false, note);
      return { status: "short", ...done };
    } catch (err2) {
      return duplicateOf(err2);
    }
  }
}

export class ChannelSaleRefusedError extends Error {}

function refusal(result: Exclude<CreateSaleResult, { status: "ok" }>): string {
  if ("reason" in result && typeof result.reason === "string") return result.reason;
  if ("variantId" in result) return `${result.status} (${result.variantId})`;
  return result.status;
}

/**
 * The one place a marketplace order becomes a Sale (KI-3; owner D-02: at dispatch). Kept small and
 * on its own because the Owner is deciding whether these sales should carry Flipkart's invoice
 * number; until then createSale numbers the bill as usual (CAP-02 untouched).
 *
 * Choices, within the existing enums and models:
 * - Payment: one UPI payment for the bill total, referenced "Flipkart <order id>". PaymentMethod has
 *   only CASH, UPI and CARD; Flipkart pays out to the bank, never into the drawer, and UPI is the
 *   bank-settled, non-cash method. offTill keeps the sale out of every till shift's count.
 * - Seller: the tenant owner. createSale needs a real user who may sell, and there is no system user.
 * - Customer: the tenant's "Flipkart Marketplace Customer", the record the Order already names.
 * - Price: createSale prices from the catalogue, as at the till; Flipkart's price stays on the Order.
 */
export async function createChannelSale(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string;
    storeId: string;
    channelId: string;
    externalOrderId: string;
    sellerUserId: string;
    customerId: string | null;
    lines: { variantId: string; quantity: number }[];
  },
) {
  const result = await createSale({
    tx,
    tenantId: input.tenantId,
    storeId: input.storeId,
    cashierUserId: input.sellerUserId,
    customerId: input.customerId,
    // Deterministic per channel order: a replayed dispatch returns this sale, never a second one.
    idempotencyKey: `flipkart-dispatch:${input.channelId}:${input.externalOrderId}`,
    lines: input.lines,
    payment: { method: "UPI", reference: `Flipkart ${input.externalOrderId}`.slice(0, 100) },
    offTill: true,
    correlationId: randomUUID(),
  });
  if (result.status !== "ok") throw new ChannelSaleRefusedError(refusal(result));
  return result.sale;
}

async function dispatchChannelOrder(channel: ChannelRef, co: ChannelOrder) {
  const setup = await resolveSetup(channel);
  if ("error" in setup) return { status: "setup_error" as const, reason: setup.error };
  try {
    const sale = await db.$transaction(async (tx) => {
      // Claim by status: a concurrent or replayed dispatch waits here, then matches nothing.
      const claimed = await tx.channelOrder.updateMany({
        where: { id: co.id, tenantId: co.tenantId, status: { in: ["RESERVED", "SHORT"] } },
        data: { status: "DISPATCHED", dispatchedAt: new Date(), lastError: null },
      });
      if (claimed.count === 0) return null;
      // Consumed before the sale, so the sale isn't refused for the order's own reservation.
      await releaseSource(tx, { tenantId: co.tenantId, source: "ORDER", sourceId: co.orderId, reason: "Dispatched on Flipkart", consumed: true });
      const order = await tx.order.findFirstOrThrow({
        where: { id: co.orderId, tenantId: co.tenantId },
        select: { storeId: true, customerId: true, items: { select: { id: true, variantId: true, quantity: true } } },
      });
      const sale = await createChannelSale(tx, {
        tenantId: co.tenantId,
        storeId: order.storeId,
        channelId: co.channelId,
        externalOrderId: co.externalOrderId,
        sellerUserId: setup.ownerUserId,
        customerId: order.customerId ?? setup.customerId,
        lines: order.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      });
      await tx.channelOrder.update({ where: { id: co.id }, data: { saleId: sale.id } });
      for (const item of order.items) {
        await tx.orderItem.update({ where: { id: item.id }, data: { fulfilledQuantity: item.quantity } });
      }
      await tx.order.update({ where: { id: co.orderId }, data: { status: "FULFILLED", version: { increment: 1 } } });
      return sale;
    });
    if (!sale) return { status: "unchanged" as const, channelOrderId: co.id, reason: "Already dispatched." };
    return { status: "dispatched" as const, channelOrderId: co.id, saleId: sale.id, billNumber: sale.billNumber };
  } catch (err) {
    if (!(err instanceof ChannelSaleRefusedError)) throw err;
    const reason = `Dispatched on Flipkart but the sale was refused: ${err.message}`.slice(0, 500);
    await db.channelOrder.update({ where: { id: co.id }, data: { lastError: reason } });
    return { status: "sale_refused" as const, channelOrderId: co.id, reason };
  }
}

async function cancelChannelOrder(co: ChannelOrder) {
  const done = await db.$transaction(async (tx) => {
    const claimed = await tx.channelOrder.updateMany({
      where: { id: co.id, tenantId: co.tenantId, status: { in: ["RESERVED", "SHORT"] } },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    if (claimed.count === 0) return false;
    await releaseSource(tx, { tenantId: co.tenantId, source: "ORDER", sourceId: co.orderId, reason: "Cancelled on Flipkart" });
    await tx.order.updateMany({
      where: { id: co.orderId, tenantId: co.tenantId, status: { notIn: ["CANCELLED", "CLOSED", "FULFILLED"] } },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: "Cancelled on Flipkart", version: { increment: 1 } },
    });
    return true;
  });
  return done
    ? { status: "cancelled" as const, channelOrderId: co.id }
    : { status: "unchanged" as const, channelOrderId: co.id, reason: "Already dispatched or cancelled." };
}

export type ChannelOrderResult =
  | { status: "reserved" | "short"; channelOrderId: string; orderNumber: string }
  | { status: "duplicate"; channelOrderId: string }
  | { status: "cancelled"; channelOrderId: string }
  | { status: "dispatched"; channelOrderId: string; saleId: string; billNumber: string }
  | { status: "unchanged"; channelOrderId?: string; reason: string }
  | { status: "sale_refused"; channelOrderId: string; reason: string }
  | { status: "unmapped"; skus: string[] }
  | { status: "lines_unavailable" }
  | { status: "setup_error"; reason: string }
  | { status: "ignored" };

/**
 * Apply one marketplace event to one order. `loadLines` is called only when the order is new to
 * G-POS, so a dispatch or cancel of a known order needs no call to the marketplace.
 */
export async function applyChannelOrderEvent(input: {
  channel: ChannelRef;
  externalOrderId: string;
  event: ChannelOrderEvent;
  loadLines: () => Promise<{ lines: ChannelOrderLine[]; buyer?: FlipkartBuyer } | null>;
}): Promise<ChannelOrderResult> {
  const { channel, externalOrderId, event } = input;
  if (event === "ignored") return { status: "ignored" };

  let co = await db.channelOrder.findUnique({
    where: { tenantId_channelId_externalOrderId: { tenantId: channel.tenantId, channelId: channel.id, externalOrderId } },
  });
  if (!co) {
    if (event === "cancelled") return { status: "unchanged", reason: "Cancelled before G-POS received it; nothing was reserved." };
    const loaded = await input.loadLines();
    if (!loaded || loaded.lines.length === 0) return { status: "lines_unavailable" };
    const received = await receiveChannelOrder(channel, externalOrderId, loaded.lines, loaded.buyer ?? {});
    if (received.status === "unmapped" || received.status === "setup_error") return received;
    if (event === "created") {
      return received.status === "duplicate"
        ? { status: "duplicate", channelOrderId: received.channelOrder.id }
        : { status: received.status, channelOrderId: received.channelOrder.id, orderNumber: received.orderNumber };
    }
    co = received.channelOrder;
  } else if (event === "created") {
    return { status: "duplicate", channelOrderId: co.id };
  }

  if (event === "cancelled") {
    if (co.status === "DISPATCHED") {
      return { status: "unchanged", channelOrderId: co.id, reason: "Cancelled after dispatch; handle it as a return." };
    }
    return cancelChannelOrder(co);
  }
  // dispatched
  if (co.status === "CANCELLED") return { status: "unchanged", channelOrderId: co.id, reason: "The order was cancelled before dispatch." };
  if (co.status === "DISPATCHED") return { status: "unchanged", channelOrderId: co.id, reason: "Already dispatched." };
  return dispatchChannelOrder(channel, co);
}

/** One line in the channel's sync log for a processed event. */
export async function logChannelOrderResult(channel: ChannelRef, externalOrderId: string, via: "webhook" | "pull", result: ChannelOrderResult) {
  if (result.status === "ignored" || result.status === "duplicate" || result.status === "unchanged") return;
  const failed = result.status === "sale_refused" || result.status === "unmapped" || result.status === "lines_unavailable" || result.status === "setup_error";
  const what: Record<string, string> = {
    reserved: "received, stock reserved",
    short: "received, stock short (nothing reserved)",
    cancelled: "cancelled, reservation released",
    dispatched: "dispatched, sale created",
    sale_refused: "dispatched, sale refused",
    unmapped: "no mapped listing",
    lines_unavailable: "lines could not be fetched from Flipkart",
    setup_error: "channel setup incomplete",
  };
  const detail =
    result.status === "dispatched" ? ` Bill ${result.billNumber}.` : result.status === "reserved" || result.status === "short" ? ` Order ${result.orderNumber}.` : "";
  const error =
    result.status === "sale_refused" || result.status === "setup_error"
      ? result.reason
      : result.status === "unmapped"
        ? `Unmapped SKUs: ${result.skus.join(", ").slice(0, 300)}`
        : result.status === "short"
          ? "Stock short; nothing reserved."
          : null;
  await db.commerceSyncLog.create({
    data: {
      tenantId: channel.tenantId,
      channelId: channel.id,
      type: "ORDERS_PULL",
      status: failed ? "FAILED" : result.status === "short" ? "PARTIAL" : "SUCCESS",
      itemsCount: 1,
      details: `Flipkart order ${externalOrderId} (${via}): ${what[result.status]}.${detail}`.slice(0, 500),
      error,
    },
  });
}
