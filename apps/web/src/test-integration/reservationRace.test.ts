import { describe, it, expect, beforeEach } from "vitest";
import { db, resetDatabase, seedTwoTenants, seedCommerce, IDS, COMMERCE_IDS, SEEDED_STOCK } from "./db";
import { db as appDb } from "@/server/db";
import { assertSellable, holdForCheckout, reserveLines } from "@/server/inventory/reservations";
import { applyStockMovement, findProjectionMismatches } from "@/server/inventory/stockLedger";

/**
 * INV-03 (GAP-09): the row lock comes before the availability count wherever stock is reserved or
 * checked for sale, so two parties can never both take the last unit.
 *
 * The interleavings are forced, not left to timing luck: the first transaction stops at a gate
 * while it holds the lock, the second is started and must still be waiting, then the gate opens.
 */

const V = COMMERCE_IDS.variantA2; // 4 on hand in store A
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((r) => (open = r));
  return { open, opened };
}

/** "waiting" while the promise is still pending after `ms`, else "settled". */
async function stateAfter(p: Promise<unknown>, ms = 400) {
  return Promise.race([p.then(() => "settled" as const, () => "settled" as const), sleep(ms).then(() => "waiting" as const)]);
}

async function activeUnits() {
  const rows = await db.stockReservation.findMany({ where: { tenantId: IDS.tenantA, variantId: V, status: "ACTIVE" } });
  return rows.reduce((s, r) => s + r.quantity, 0);
}

beforeEach(async () => {
  await resetDatabase();
  await seedTwoTenants();
  await seedCommerce();
});

describe("INV-03: two reservations for the last unit", () => {
  it("the second waits on the row lock, then is refused; exactly one holds the unit", async () => {
    // Hold 3 of the 4 so exactly one unit is free.
    const base = await holdForCheckout({ tenantId: IDS.tenantA, storeId: IDS.storeA, checkoutId: "chk-base", lines: [{ variantId: V, quantity: SEEDED_STOCK.variantA2 - 1 }], actorUserId: IDS.ownerA });
    expect(base.status).toBe("ok");

    const reserved = gate();
    const commit = gate();
    const first = appDb.$transaction(async (tx) => {
      await reserveLines(tx, { tenantId: IDS.tenantA, storeId: IDS.storeA, source: "CHECKOUT", sourceId: "chk-1", lines: [{ variantId: V, quantity: 1 }], actorUserId: IDS.ownerA, keyPrefix: "race-1" });
      reserved.open();
      await commit.opened;
    });
    await reserved.opened;

    const second = holdForCheckout({ tenantId: IDS.tenantA, storeId: IDS.storeA, checkoutId: "chk-2", lines: [{ variantId: V, quantity: 1 }], actorUserId: IDS.ownerA });
    expect(await stateAfter(second)).toBe("waiting");

    commit.open();
    await first;
    expect(await second).toEqual({ status: "short", variantId: V, available: 0 });
    expect(await activeUnits()).toBe(SEEDED_STOCK.variantA2);
  });

  it("many reservations racing for the last unit: exactly one succeeds", async () => {
    await holdForCheckout({ tenantId: IDS.tenantA, storeId: IDS.storeA, checkoutId: "chk-base", lines: [{ variantId: V, quantity: SEEDED_STOCK.variantA2 - 1 }], actorUserId: IDS.ownerA });
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        holdForCheckout({ tenantId: IDS.tenantA, storeId: IDS.storeA, checkoutId: `chk-r${i}`, lines: [{ variantId: V, quantity: 1 }], actorUserId: IDS.ownerA }),
      ),
    );
    expect(results.filter((r) => r.status === "ok")).toHaveLength(1);
    expect(results.filter((r) => r.status === "short")).toHaveLength(4);
    expect(await activeUnits()).toBe(SEEDED_STOCK.variantA2);
  });
});

describe("INV-03: a sale's sellable check against a concurrent reservation", () => {
  it("assertSellable holds the lock, so a reservation cannot slip in before the stock goes down", async () => {
    const checked = gate();
    const commit = gate();
    // Sell the whole shelf: with no reservation yet, the old code counted 0 and skipped the lock.
    const sale = appDb.$transaction(async (tx) => {
      await assertSellable(tx, { tenantId: IDS.tenantA, storeId: IDS.storeA, variantId: V, quantity: SEEDED_STOCK.variantA2 });
      checked.open();
      await commit.opened;
      await applyStockMovement(tx, {
        tenantId: IDS.tenantA,
        storeId: IDS.storeA,
        variantId: V,
        type: "SALE",
        quantityDelta: -SEEDED_STOCK.variantA2,
        idempotencyKey: "race-sale-1",
      });
    });
    await checked.opened;

    const hold = holdForCheckout({ tenantId: IDS.tenantA, storeId: IDS.storeA, checkoutId: "chk-late", lines: [{ variantId: V, quantity: 1 }], actorUserId: IDS.ownerA });
    expect(await stateAfter(hold)).toBe("waiting");

    commit.open();
    await sale;
    expect(await hold).toEqual({ status: "short", variantId: V, available: 0 });
    expect(await activeUnits()).toBe(0);
    expect((await db.stockLevel.findFirstOrThrow({ where: { storeId: IDS.storeA, variantId: V } })).quantity).toBe(0);
    expect(await findProjectionMismatches(db, IDS.tenantA)).toEqual([]);
  });
});
