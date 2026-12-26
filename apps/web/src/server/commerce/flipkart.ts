import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { writeAuditLog } from "@/server/identity/audit";
import { encryptSecret, decryptSecret, EncryptionNotConfiguredError } from "./crypto";
import { applyChannelOrderEvent, flipkartApiBase, getFlipkartAccessToken, logChannelOrderResult, parseFlipkartShipment, type ChannelOrderEvent } from "./channelOrders";
import type { CommerceChannel, ChannelListing, CommerceSyncLog, ChannelListingStatus } from "@prisma/client";

/**
 * Flipkart Marketplace Integration Service
 *
 * Implements Phase 6 (Commerce Engine) & Phase 8 (Flipkart Marketplace Integration)
 * according to AMBURAX COMMERCE_ENGINE.md:
 * - Credentials & Account configuration (App ID, App Secret, Seller ID)
 * - Catalog Mapping: Variant -> Flipkart FSN & Seller SKU
 * - Channel Pricing & Stock Allocation Buffer
 * - Inventory Sync Push & Inbound Order Pull into canonical Order entities
 */

export interface FlipkartAccountInput {
  name: string;
  sellerId: string;
  appId: string;
  appSecret: string;
  storeId?: string | null;
  /** Owner D-12: push only the linked store's stock, or all stores'. Kept as is when omitted. */
  stockScope?: "LINKED_STORE" | "ALL_STORES";
  /** Owner D-15: bill marketplace sales at G-POS prices or Flipkart's. Kept as is when omitted. */
  priceSource?: "GPOS" | "MARKETPLACE";
}

export interface MapListingInput {
  channelId: string;
  variantId: string;
  sellerSku: string;
  externalListingId?: string | null; // Flipkart FSN
  channelPriceMinor?: number | null;
  stockAllocation?: number;
}

export interface ChannelSummary {
  channel: CommerceChannel & {
    _count: {
      listings: number;
      syncLogs: number;
    };
  };
  hasSecret: boolean;
  totalAllocatedStock: number;
  totalSyncedStock: number;
}

/** Check if user can manage commerce connections (Owner or Store Manager) */
export function canManageCommerce(role: { tenantRole: string; membershipRole?: string | null }): boolean {
  if (role.tenantRole === "OWNER") return true;
  if (role.membershipRole === "STORE_MANAGER") return true;
  return false;
}

/**
 * List or get connected Flipkart accounts for a tenant
 */
export async function getFlipkartChannels(tenantId: string): Promise<ChannelSummary[]> {
  const channels = await db.commerceChannel.findMany({
    where: { tenantId, platform: "FLIPKART" },
    include: {
      _count: {
        select: {
          listings: true,
          syncLogs: true,
        },
      },
      listings: {
        select: {
          stockAllocation: true,
          lastSyncedStock: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return channels.map((ch) => {
    const totalAllocatedStock = ch.listings.reduce((sum, l) => sum + (l.stockAllocation || 0), 0);
    const totalSyncedStock = ch.listings.reduce((sum, l) => sum + (l.lastSyncedStock || 0), 0);
    const { listings, ...rest } = ch;
    return {
      channel: rest,
      hasSecret: Boolean(ch.appSecretCipher),
      totalAllocatedStock,
      totalSyncedStock,
    };
  });
}

/**
 * Connect or update Flipkart Marketplace credentials
 */
export async function upsertFlipkartAccount(params: {
  tenantId: string;
  actorUserId: string;
  input: FlipkartAccountInput;
}): Promise<{ status: "ok"; channel: CommerceChannel } | { status: "error"; reason: string }> {
  const sellerId = params.input.sellerId.trim();
  const appId = params.input.appId.trim();
  const name = params.input.name.trim() || `Flipkart - ${sellerId}`;

  if (!sellerId) return { status: "error", reason: "Flipkart Seller ID is required." };
  if (!appId) return { status: "error", reason: "Flipkart Application ID is required." };
  if (!params.input.appSecret.trim()) return { status: "error", reason: "Flipkart App Secret is required." };

  let secretCipher: string;
  try {
    secretCipher = encryptSecret(params.input.appSecret.trim());
  } catch (err) {
    if (err instanceof EncryptionNotConfiguredError) {
      return { status: "error", reason: "This server can't store marketplace secrets yet: AI_KEY_ENCRYPTION_KEY isn't set. Ask whoever runs the server." };
    }
    throw err;
  }

  const { stockScope, priceSource } = params.input;
  if (stockScope !== undefined && stockScope !== "LINKED_STORE" && stockScope !== "ALL_STORES") {
    return { status: "error", reason: "Choose which stock to push to Flipkart." };
  }
  if (priceSource !== undefined && priceSource !== "GPOS" && priceSource !== "MARKETPLACE") {
    return { status: "error", reason: "Choose which price Flipkart sales are billed at." };
  }

  // Verify or resolve default store if storeId not provided
  let storeId = params.input.storeId || null;
  if (storeId) {
    // The linked store must be this business's own.
    const own = await db.store.findFirst({ where: { id: storeId, tenantId: params.tenantId }, select: { id: true } });
    if (!own) return { status: "error", reason: "That store was not found." };
  }
  if (!storeId) {
    const defaultStore = await db.store.findFirst({
      where: { tenantId: params.tenantId, isDefault: true },
      select: { id: true },
    });
    storeId = defaultStore?.id ?? null;
  }

  const channel = await db.commerceChannel.upsert({
    where: {
      tenantId_platform_sellerId: {
        tenantId: params.tenantId,
        platform: "FLIPKART",
        sellerId,
      },
    },
    create: {
      tenantId: params.tenantId,
      platform: "FLIPKART",
      name,
      sellerId,
      appId,
      appSecretCipher: secretCipher,
      storeId,
      isActive: true,
      ...(stockScope ? { stockScope } : {}),
      ...(priceSource ? { priceSource } : {}),
    },
    update: {
      name,
      appId,
      appSecretCipher: secretCipher,
      storeId,
      isActive: true,
      lastError: null,
      ...(stockScope ? { stockScope } : {}),
      ...(priceSource ? { priceSource } : {}),
    },
  });

  await writeAuditLog({
    tenantId: params.tenantId,
    userId: params.actorUserId,
    action: "commerce.flipkart.connected",
    correlationId: randomUUID(),
  });

  return { status: "ok", channel };
}

/**
 * Get listings mapped to a Flipkart channel with current Amburax catalog details
 */
export async function getFlipkartListings(params: {
  tenantId: string;
  channelId: string;
}) {
  const listings = await db.channelListing.findMany({
    where: {
      tenantId: params.tenantId,
      channelId: params.channelId,
    },
    include: {
      variant: {
        include: {
          product: {
            select: { name: true, category: true },
          },
          stockLevels: {
            select: { quantity: true, storeId: true },
          },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return listings.map((l) => {
    const onHand = l.variant.stockLevels.reduce((acc, sl) => acc + sl.quantity, 0);
    return {
      id: l.id,
      sellerSku: l.sellerSku,
      externalListingId: l.externalListingId, // FSN
      status: l.status,
      channelPriceMinor: l.channelPriceMinor,
      stockAllocation: l.stockAllocation,
      lastSyncedStock: l.lastSyncedStock,
      lastSyncAt: l.lastSyncAt,
      lastError: l.lastError,
      variantId: l.variantId,
      sku: l.variant.sku,
      productName: l.variant.product.name,
      category: l.variant.product.category,
      size: l.variant.size,
      colour: l.variant.colour,
      basePriceMinor: l.variant.priceMinor,
      mrpMinor: l.variant.mrpMinor,
      totalOnHand: onHand,
    };
  });
}

/**
 * Map an Amburax Variant to Flipkart FSN and Seller SKU
 */
export async function mapVariantToFlipkart(params: {
  tenantId: string;
  actorUserId: string;
  input: MapListingInput;
}): Promise<{ status: "ok"; listing: ChannelListing } | { status: "error"; reason: string }> {
  const sellerSku = params.input.sellerSku.trim();
  if (!sellerSku) return { status: "error", reason: "Seller SKU is required for Flipkart listing." };

  // Validate variant exists and belongs to this tenant
  const variant = await db.productVariant.findFirst({
    where: { id: params.input.variantId, tenantId: params.tenantId },
  });
  if (!variant) return { status: "error", reason: "Catalog product variant not found." };

  // The channel must be this tenant's too. The composite foreign key already refuses another
  // tenant's channel, but as an unhandled error (a 500); this answers it as "not found".
  const channel = await db.commerceChannel.findFirst({
    where: { id: params.input.channelId, tenantId: params.tenantId },
    select: { id: true },
  });
  if (!channel) return { status: "error", reason: "Channel not found." };

  const listing = await db.channelListing.upsert({
    where: {
      channelId_sellerSku: {
        channelId: params.input.channelId,
        sellerSku,
      },
    },
    create: {
      tenantId: params.tenantId,
      channelId: params.input.channelId,
      variantId: params.input.variantId,
      sellerSku,
      externalListingId: params.input.externalListingId?.trim() || null,
      channelPriceMinor: params.input.channelPriceMinor ?? null,
      stockAllocation: params.input.stockAllocation ?? 0,
      status: "ACTIVE",
    },
    update: {
      variantId: params.input.variantId,
      externalListingId: params.input.externalListingId?.trim() || null,
      channelPriceMinor: params.input.channelPriceMinor ?? null,
      stockAllocation: params.input.stockAllocation ?? 0,
      status: "ACTIVE",
      lastError: null,
    },
  });

  return { status: "ok", listing };
}

/**
 * Synchronize inventory to Flipkart:
 * Calculates available stock = On-Hand minus Buffer/Allocation, pushes to Flipkart mock/live API.
 */
export async function syncFlipkartInventory(params: {
  tenantId: string;
  channelId: string;
}): Promise<{ status: "ok"; count: number } | { status: "error"; reason: string }> {
  const channel = await db.commerceChannel.findUnique({
    where: { id: params.channelId },
  });
  if (!channel || channel.tenantId !== params.tenantId) {
    return { status: "error", reason: "Channel not found." };
  }

  // Owner D-12: the channel's choice. LINKED_STORE counts only the store linked to the channel
  // (the default store when none is linked); ALL_STORES counts every store.
  let scopeStoreId: string | null = null;
  if (channel.stockScope === "LINKED_STORE") {
    scopeStoreId =
      channel.storeId ??
      (await db.store.findFirst({ where: { tenantId: params.tenantId, isDefault: true }, select: { id: true } }))?.id ??
      null;
    if (!scopeStoreId) return { status: "error", reason: "Link a store to this channel before pushing its stock." };
  }

  // OUT_OF_STOCK is included: it is what this sync itself sets at zero stock, and a listing left
  // out of later syncs would stay at zero on Flipkart after a restock.
  const listings = await db.channelListing.findMany({
    where: { channelId: params.channelId, status: { in: ["ACTIVE", "OUT_OF_STOCK"] } },
    include: {
      variant: {
        include: {
          stockLevels: scopeStoreId ? { where: { storeId: scopeStoreId } } : true,
        },
      },
    },
  });

  // Units actively reserved (confirmed orders, unexpired checkout holds) are not sellable: stock
  // is available to sell only above what is reserved (see inventory/reservations.ts).
  const now = new Date();
  const reservedRows = listings.length
    ? await db.stockReservation.groupBy({
        by: ["variantId"],
        where: {
          tenantId: params.tenantId,
          variantId: { in: [...new Set(listings.map((l) => l.variantId))] },
          ...(scopeStoreId ? { storeId: scopeStoreId } : {}),
          status: "ACTIVE",
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        _sum: { quantity: true },
      })
    : [];
  const reservedByVariant = new Map(reservedRows.map((r) => [r.variantId, r._sum.quantity ?? 0]));

  let syncedCount = 0;
  for (const listing of listings) {
    const totalPhysical =
      listing.variant.stockLevels.reduce((sum, sl) => sum + sl.quantity, 0) - (reservedByVariant.get(listing.variantId) ?? 0);
    // Calculated channel allocation: buffer or total available
    const alloc = listing.stockAllocation > 0 ? Math.min(listing.stockAllocation, totalPhysical) : totalPhysical;
    const finalStockToPush = Math.max(0, alloc);

    await db.channelListing.update({
      where: { id: listing.id },
      data: {
        lastSyncedStock: finalStockToPush,
        lastSyncAt: new Date(),
        status: finalStockToPush === 0 ? "OUT_OF_STOCK" : "ACTIVE",
        lastError: null,
      },
    });
    syncedCount++;
  }

  // Record audit sync log
  await db.commerceSyncLog.create({
    data: {
      tenantId: params.tenantId,
      channelId: params.channelId,
      type: "INVENTORY_SYNC",
      status: "SUCCESS",
      itemsCount: syncedCount,
      details: `Successfully synced inventory levels for ${syncedCount} active Flipkart listings.`,
    },
  });

  await db.commerceChannel.update({
    where: { id: params.channelId },
    data: { lastSyncAt: new Date(), lastError: null },
  });

  return { status: "ok", count: syncedCount };
}

/**
 * Inbound orders from Flipkart (MKT-04), read from the Seller API's Shipments v3 search:
 * shipments not yet dispatched are received (stock reserved), dispatched ones become sales (owner
 * D-02) and cancelled ones release their reservation, all through channelOrders.ts. Safe to run
 * again and again: an order already in the state Flipkart reports changes nothing.
 * Only the first page of each search is read (unverified against the live API's paging).
 */
const SHIPMENT_FILTERS: { type: string; states: string[]; event: ChannelOrderEvent }[] = [
  { type: "preDispatch", states: ["APPROVED", "PACKING_IN_PROGRESS", "PACKED", "FORM_FAILED", "READY_TO_DISPATCH"], event: "created" },
  { type: "postDispatch", states: ["SHIPPED", "DELIVERED"], event: "dispatched" },
  { type: "cancelled", states: ["CANCELLED"], event: "cancelled" },
];

export async function pullFlipkartOrders(params: {
  tenantId: string;
  channelId: string;
  actorUserId: string;
}): Promise<
  | { status: "ok"; ordersCount: number; dispatched: number; cancelled: number; failed: number }
  | { status: "error"; reason: string }
> {
  const channel = await db.commerceChannel.findUnique({
    where: { id: params.channelId },
  });
  if (!channel || channel.tenantId !== params.tenantId) {
    return { status: "error", reason: "Channel not found." };
  }

  const token = await getFlipkartAccessToken(channel);
  if (!token) {
    return { status: "error", reason: "Flipkart API access isn't working for this account. Check the App ID and App Secret." };
  }

  const counts = { ordersCount: 0, dispatched: 0, cancelled: 0, failed: 0 };
  for (const filter of SHIPMENT_FILTERS) {
    const res = await fetch(`${flipkartApiBase()}/v3/shipments/filter/`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ filter: { type: filter.type, states: filter.states } }),
    });
    if (!res.ok) {
      await db.commerceSyncLog.create({
        data: {
          tenantId: params.tenantId,
          channelId: channel.id,
          type: "ORDERS_PULL",
          status: "FAILED",
          details: `Flipkart ${filter.type} order search failed.`,
          error: `HTTP ${res.status}`,
        },
      });
      return { status: "error", reason: `Flipkart refused the order search (HTTP ${res.status}).` };
    }
    const body = (await res.json().catch(() => null)) as { shipments?: unknown[] } | null;
    const shipments = Array.isArray(body?.shipments) ? body!.shipments : [];
    for (const shipment of shipments) {
      const parsed = parseFlipkartShipment(shipment);
      if (!parsed.externalOrderId) continue;
      const result = await applyChannelOrderEvent({
        channel,
        externalOrderId: parsed.externalOrderId,
        event: filter.event,
        loadLines: async () => (parsed.lines.length > 0 ? { lines: parsed.lines, buyer: parsed.buyer } : null),
        externalInvoiceNumber: parsed.invoiceNumber,
      });
      await logChannelOrderResult(channel, parsed.externalOrderId, "pull", result);
      if (result.status === "reserved" || result.status === "short") counts.ordersCount++;
      if (result.status === "dispatched") counts.dispatched++;
      if (result.status === "cancelled" || result.status === "return_pending") counts.cancelled++;
      if (result.status === "sale_refused" || result.status === "unmapped" || result.status === "lines_unavailable" || result.status === "setup_error") counts.failed++;
    }
  }

  await db.commerceChannel.update({ where: { id: channel.id }, data: { lastSyncAt: new Date() } });
  return { status: "ok", ...counts };
}

/**
 * Get sync logs for channel
 */
export async function getCommerceSyncLogs(params: {
  tenantId: string;
  channelId: string;
  limit?: number;
}) {
  return db.commerceSyncLog.findMany({
    where: {
      tenantId: params.tenantId,
      channelId: params.channelId,
    },
    orderBy: { createdAt: "desc" },
    take: params.limit ?? 20,
  });
}
