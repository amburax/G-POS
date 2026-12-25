import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { createSession } from "@/server/identity/session";
import { decryptSecret } from "@/server/commerce/crypto";
import {
  getCommerceSyncLogs,
  getFlipkartListings,
  mapVariantToFlipkart,
  syncFlipkartInventory,
  upsertFlipkartAccount,
} from "@/server/commerce/flipkart";
import { POST as connectRoute } from "@/app/api/v1/commerce/flipkart/channels/route";
import { POST as syncRoute } from "@/app/api/v1/commerce/flipkart/sync/route";
import { COMMERCE_IDS, IDS, db, resetDatabase, seedCommerce, seedTwoTenants } from "./db";

/**
 * MKT-01..03: the Flipkart connector against real PostgreSQL.
 *
 * The connector has no HTTP client today: the inventory "push" computes the stock and records it on
 * the listing, and nothing leaves the server. `fetch` is stubbed to fail loudly, so if a live call
 * is ever added these tests show it, and until then they prove no network call is made.
 *
 * The webhook and the order pull are deliberately not covered here (lane MKT is changing them).
 */

const KEY = "integration-test-key-0123456789abcdef-0123456789";

let fetchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  vi.stubEnv("AI_KEY_ENCRYPTION_KEY", KEY);
  fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network in tests"));
  await resetDatabase();
  await seedTwoTenants();
  await seedCommerce();
});

afterEach(() => {
  fetchSpy.mockRestore();
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await resetDatabase();
});

async function connect(tenantId: string = IDS.tenantA, sellerId = "SELLER-A") {
  const res = await upsertFlipkartAccount({
    tenantId,
    actorUserId: tenantId === IDS.tenantA ? IDS.ownerA : IDS.ownerB,
    input: { name: "", sellerId, appId: "app-1", appSecret: "s3cret-value" },
  });
  if (res.status !== "ok") throw new Error(`connect failed: ${res.reason}`);
  return res.channel;
}

async function map(channelId: string, variantId: string, sellerSku: string, stockAllocation = 0) {
  const res = await mapVariantToFlipkart({
    tenantId: IDS.tenantA,
    actorUserId: IDS.ownerA,
    input: { channelId, variantId, sellerSku, externalListingId: `FSN-${sellerSku}`, stockAllocation },
  });
  if (res.status !== "ok") throw new Error(`map failed: ${res.reason}`);
  return res.listing;
}

async function reserve(variantId: string, quantity: number, extra: { status?: "ACTIVE" | "RELEASED"; expiresAt?: Date | null } = {}) {
  await db.stockReservation.create({
    data: {
      tenantId: IDS.tenantA,
      storeId: IDS.storeA,
      variantId,
      quantity,
      source: extra.expiresAt === undefined ? "ORDER" : "CHECKOUT",
      sourceId: `src-${Math.random()}`,
      status: extra.status ?? "ACTIVE",
      expiresAt: extra.expiresAt ?? null,
      idempotencyKey: `res-${Math.random()}`,
      createdByUserId: IDS.ownerA,
    },
  });
}

function request(url: string, token: string, body: unknown) {
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `${env.SESSION_COOKIE_NAME}=${token}` },
    body: JSON.stringify(body),
  });
}

async function sessionFor(userId: string, tenantId: string = IDS.tenantA) {
  return (await createSession({ userId, tenantId, ip: "127.0.0.1", userAgent: "vitest" })).token;
}

describe("MKT-01 connect a Flipkart seller account", () => {
  it("stores the account with the secret encrypted, on the default store, and audits it", async () => {
    const channel = await connect();
    expect(channel).toMatchObject({
      tenantId: IDS.tenantA,
      platform: "FLIPKART",
      sellerId: "SELLER-A",
      name: "Flipkart - SELLER-A",
      storeId: IDS.storeA,
      isActive: true,
    });
    expect(channel.appSecretCipher).not.toContain("s3cret-value");
    expect(decryptSecret(channel.appSecretCipher!)).toBe("s3cret-value");

    const audit = await db.auditLog.findMany({ where: { tenantId: IDS.tenantA, action: "commerce.flipkart.connected" } });
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain("s3cret-value");
  });

  it("connecting the same seller again updates the one account and clears its last error", async () => {
    const first = await connect();
    await db.commerceChannel.update({ where: { id: first.id }, data: { lastError: "token expired" } });
    const again = await upsertFlipkartAccount({
      tenantId: IDS.tenantA,
      actorUserId: IDS.ownerA,
      input: { name: "Main shop", sellerId: " SELLER-A ", appId: "app-2", appSecret: "new-secret" },
    });
    expect(again.status).toBe("ok");
    const rows = await db.commerceChannel.findMany({ where: { tenantId: IDS.tenantA } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: first.id, name: "Main shop", appId: "app-2", lastError: null });
    expect(decryptSecret(rows[0]!.appSecretCipher!)).toBe("new-secret");
  });

  it("the same seller id in another tenant is a separate account", async () => {
    const a = await connect(IDS.tenantA, "SELLER-X");
    const b = await connect(IDS.tenantB, "SELLER-X");
    expect(a.id).not.toBe(b.id);
    expect(b).toMatchObject({ tenantId: IDS.tenantB, storeId: IDS.storeB });
  });

  it("refuses missing fields, and refuses to store a secret without the server key", async () => {
    const base = { name: "", sellerId: "S", appId: "A", appSecret: "x" };
    for (const input of [{ ...base, sellerId: " " }, { ...base, appId: "" }, { ...base, appSecret: "  " }]) {
      const res = await upsertFlipkartAccount({ tenantId: IDS.tenantA, actorUserId: IDS.ownerA, input });
      expect(res.status).toBe("error");
    }
    vi.stubEnv("AI_KEY_ENCRYPTION_KEY", "");
    const noKey = await upsertFlipkartAccount({ tenantId: IDS.tenantA, actorUserId: IDS.ownerA, input: base });
    expect(noKey).toMatchObject({ status: "error", reason: expect.stringContaining("AI_KEY_ENCRYPTION_KEY") });
    expect(await db.commerceChannel.count()).toBe(0);
  });

  it("a sync writes a log that only this tenant can read, newest first", async () => {
    const channel = await connect();
    await map(channel.id, COMMERCE_IDS.variantA1, "SKU-A1");
    await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId: channel.id });
    await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId: channel.id });

    const logs = await getCommerceSyncLogs({ tenantId: IDS.tenantA, channelId: channel.id });
    expect(logs).toHaveLength(2);
    expect(logs[0]).toMatchObject({ type: "INVENTORY_SYNC", status: "SUCCESS", itemsCount: 1 });
    expect(logs[0]!.createdAt.getTime()).toBeGreaterThanOrEqual(logs[1]!.createdAt.getTime());
    expect(await getCommerceSyncLogs({ tenantId: IDS.tenantA, channelId: channel.id, limit: 1 })).toHaveLength(1);
    expect(await getCommerceSyncLogs({ tenantId: IDS.tenantB, channelId: channel.id })).toEqual([]);
  });

  it("only an owner or store manager may connect an account through the API", async () => {
    await db.storeMembership.create({
      data: { tenantId: IDS.tenantA, userId: IDS.staffA, storeId: IDS.storeA, role: "CASHIER" },
    });
    const body = { sellerId: "SELLER-API", appId: "app", appSecret: "secret" };
    const url = "http://127.0.0.1/api/v1/commerce/flipkart/channels";

    const cashier = await connectRoute(request(url, await sessionFor(IDS.staffA), body));
    expect(cashier.status).toBe(403);
    expect(await db.commerceChannel.count()).toBe(0);

    await db.storeMembership.update({
      where: { userId_storeId: { userId: IDS.staffA, storeId: IDS.storeA } },
      data: { role: "STORE_MANAGER" },
    });
    const manager = await connectRoute(request(url, await sessionFor(IDS.staffA), body));
    expect(manager.status).toBe(200);
    expect(await db.commerceChannel.count({ where: { tenantId: IDS.tenantA, sellerId: "SELLER-API" } })).toBe(1);
  });
});

describe("MKT-02 map Flipkart listings to variants", () => {
  it("maps a seller SKU to a variant, and mapping the SKU again re-points the same listing", async () => {
    const channel = await connect();
    const listing = await map(channel.id, COMMERCE_IDS.variantA1, " SKU-1 ", 5);
    expect(listing).toMatchObject({
      tenantId: IDS.tenantA,
      channelId: channel.id,
      variantId: COMMERCE_IDS.variantA1,
      sellerSku: "SKU-1",
      externalListingId: "FSN- SKU-1",
      stockAllocation: 5,
      status: "ACTIVE",
    });

    await db.channelListing.update({ where: { id: listing.id }, data: { status: "ERROR", lastError: "rejected" } });
    const remapped = await map(channel.id, COMMERCE_IDS.variantA2, "SKU-1");
    expect(remapped).toMatchObject({ id: listing.id, variantId: COMMERCE_IDS.variantA2, status: "ACTIVE", lastError: null });
    expect(await db.channelListing.count()).toBe(1);

    const listed = await getFlipkartListings({ tenantId: IDS.tenantA, channelId: channel.id });
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ sku: "A-SHIRT-L", productName: "A Shirt", totalOnHand: 4 });
  });

  it("refuses a blank seller SKU", async () => {
    const channel = await connect();
    const res = await mapVariantToFlipkart({
      tenantId: IDS.tenantA,
      actorUserId: IDS.ownerA,
      input: { channelId: channel.id, variantId: COMMERCE_IDS.variantA1, sellerSku: "   " },
    });
    expect(res.status).toBe("error");
    expect(await db.channelListing.count()).toBe(0);
  });

  it("refuses another tenant's variant", async () => {
    const channel = await connect();
    const res = await mapVariantToFlipkart({
      tenantId: IDS.tenantA,
      actorUserId: IDS.ownerA,
      input: { channelId: channel.id, variantId: COMMERCE_IDS.variantB1, sellerSku: "SKU-B" },
    });
    expect(res).toEqual({ status: "error", reason: "Catalog product variant not found." });
    expect(await db.channelListing.count()).toBe(0);
  });

  it("refuses another tenant's channel and leaves that tenant's listing untouched", async () => {
    const channelB = await connect(IDS.tenantB, "SELLER-B");
    const listingB = await mapVariantToFlipkart({
      tenantId: IDS.tenantB,
      actorUserId: IDS.ownerB,
      input: { channelId: channelB.id, variantId: COMMERCE_IDS.variantB1, sellerSku: "SHARED-SKU", stockAllocation: 3 },
    });
    expect(listingB.status).toBe("ok");

    const intrusion = await mapVariantToFlipkart({
      tenantId: IDS.tenantA,
      actorUserId: IDS.ownerA,
      input: { channelId: channelB.id, variantId: COMMERCE_IDS.variantA1, sellerSku: "SHARED-SKU", stockAllocation: 99 },
    });
    expect(intrusion).toEqual({ status: "error", reason: "Channel not found." });

    const fresh = await mapVariantToFlipkart({
      tenantId: IDS.tenantA,
      actorUserId: IDS.ownerA,
      input: { channelId: channelB.id, variantId: COMMERCE_IDS.variantA1, sellerSku: "NEW-SKU" },
    });
    expect(fresh).toEqual({ status: "error", reason: "Channel not found." });

    const rows = await db.channelListing.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ tenantId: IDS.tenantB, variantId: COMMERCE_IDS.variantB1, stockAllocation: 3 });
    expect(await getFlipkartListings({ tenantId: IDS.tenantA, channelId: channelB.id })).toEqual([]);
  });
});

describe("MKT-03 push stock to Flipkart", () => {
  it("pushes on-hand stock, capped by the channel allocation, logs it and makes no network call", async () => {
    const channel = await connect();
    const a1 = await map(channel.id, COMMERCE_IDS.variantA1, "SKU-A1");
    const a2 = await map(channel.id, COMMERCE_IDS.variantA2, "SKU-A2", 2);

    const res = await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId: channel.id });
    expect(res).toEqual({ status: "ok", count: 2 });

    const after = await db.channelListing.findMany({ where: { id: { in: [a1.id, a2.id] } } });
    const byId = new Map(after.map((l) => [l.id, l]));
    expect(byId.get(a1.id)).toMatchObject({ lastSyncedStock: 10, status: "ACTIVE" });
    expect(byId.get(a2.id)).toMatchObject({ lastSyncedStock: 2, status: "ACTIVE" });
    expect(byId.get(a1.id)!.lastSyncAt).toBeInstanceOf(Date);

    const log = await db.commerceSyncLog.findFirstOrThrow({ where: { channelId: channel.id } });
    expect(log).toMatchObject({ tenantId: IDS.tenantA, type: "INVENTORY_SYNC", status: "SUCCESS", itemsCount: 2 });
    expect((await db.commerceChannel.findUniqueOrThrow({ where: { id: channel.id } })).lastSyncAt).toBeInstanceOf(Date);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("pushes sellable stock: on hand minus active reservations (released and expired holds don't count)", async () => {
    const channel = await connect();
    const a1 = await map(channel.id, COMMERCE_IDS.variantA1, "SKU-A1");
    await reserve(COMMERCE_IDS.variantA1, 3); // confirmed order: counts
    await reserve(COMMERCE_IDS.variantA1, 2, { expiresAt: new Date(Date.now() + 10 * 60_000) }); // live checkout hold: counts
    await reserve(COMMERCE_IDS.variantA1, 4, { expiresAt: new Date(Date.now() - 60_000) }); // expired hold: ignored
    await reserve(COMMERCE_IDS.variantA1, 1, { status: "RELEASED" }); // released: ignored

    await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId: channel.id });
    expect((await db.channelListing.findUniqueOrThrow({ where: { id: a1.id } })).lastSyncedStock).toBe(10 - 3 - 2);
  });

  it("a fully reserved variant goes out of stock, and comes back once stock is sellable again", async () => {
    const channel = await connect();
    const a2 = await map(channel.id, COMMERCE_IDS.variantA2, "SKU-A2");
    await reserve(COMMERCE_IDS.variantA2, 4);

    await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId: channel.id });
    expect(await db.channelListing.findUniqueOrThrow({ where: { id: a2.id } })).toMatchObject({
      lastSyncedStock: 0,
      status: "OUT_OF_STOCK",
    });

    await db.stockReservation.updateMany({ where: { variantId: COMMERCE_IDS.variantA2 }, data: { status: "RELEASED" } });
    const res = await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId: channel.id });
    expect(res).toEqual({ status: "ok", count: 1 });
    expect(await db.channelListing.findUniqueOrThrow({ where: { id: a2.id } })).toMatchObject({
      lastSyncedStock: 4,
      status: "ACTIVE",
    });
  });

  it("a listing a previous sync marked out of stock is pushed again after a restock", async () => {
    const channel = await connect();
    const a1 = await map(channel.id, COMMERCE_IDS.variantA1, "SKU-A1");
    await db.channelListing.update({ where: { id: a1.id }, data: { status: "OUT_OF_STOCK", lastSyncedStock: 0 } });

    expect(await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId: channel.id })).toEqual({ status: "ok", count: 1 });
    expect(await db.channelListing.findUniqueOrThrow({ where: { id: a1.id } })).toMatchObject({
      lastSyncedStock: 10,
      status: "ACTIVE",
    });
  });

  it("refuses another tenant's channel without touching its listings or writing a log", async () => {
    const channelB = await connect(IDS.tenantB, "SELLER-B");
    await mapVariantToFlipkart({
      tenantId: IDS.tenantB,
      actorUserId: IDS.ownerB,
      input: { channelId: channelB.id, variantId: COMMERCE_IDS.variantB1, sellerSku: "SKU-B1" },
    });

    expect(await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId: channelB.id })).toEqual({
      status: "error",
      reason: "Channel not found.",
    });
    expect(await syncFlipkartInventory({ tenantId: IDS.tenantA, channelId: "no-such-channel" })).toMatchObject({ status: "error" });
    expect(await db.commerceSyncLog.count()).toBe(0);
    expect((await db.channelListing.findFirstOrThrow({ where: { channelId: channelB.id } })).lastSyncAt).toBeNull();
  });

  it("the sync API refuses a cashier and turns a refused channel into a 400", async () => {
    const channel = await connect();
    await db.storeMembership.create({
      data: { tenantId: IDS.tenantA, userId: IDS.staffA, storeId: IDS.storeA, role: "CASHIER" },
    });
    const url = "http://127.0.0.1/api/v1/commerce/flipkart/sync";
    const cashier = await syncRoute(request(url, await sessionFor(IDS.staffA), { channelId: channel.id, action: "sync_inventory" }));
    expect(cashier.status).toBe(403);

    const owner = await sessionFor(IDS.ownerA);
    expect((await syncRoute(request(url, owner, { channelId: channel.id, action: "sync_inventory" }))).status).toBe(200);
    expect((await syncRoute(request(url, owner, { channelId: "nope", action: "sync_inventory" }))).status).toBe(400);
    expect(await db.commerceSyncLog.count({ where: { channelId: channel.id } })).toBe(1);
  });
});
