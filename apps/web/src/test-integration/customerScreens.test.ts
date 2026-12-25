import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getCustomerAnalytics,
  getCustomerDetail,
  getCustomerSummary,
  listCustomers,
} from "@/server/sales/customers";
import { getCustomerHistory } from "@/server/sales/customerHistory";
import { getTopCustomers, isTopCustomerWindow } from "@/server/sales/topCustomers";
import { IDS, db, resetDatabase, seedTwoTenants } from "./db";

/**
 * CUS-01 (customer list, profile, purchase history: app/(app)/customers) and CUS-03 (top customers:
 * customers/top), through the server functions those screens call, against real PostgreSQL.
 *
 * Already covered elsewhere and not repeated here: segment + query filters and detail
 * (customersList.test.ts), profile aggregates and cross-tenant detail (customerProfile.test.ts),
 * the Inactive tab (customerInactiveFilter.test.ts, customerInactiveTab.test.tsx), history top
 * items and segments (opsScreens.test.ts).
 *
 * One read-only data set, seeded once. Money in paise.
 */

const DAY = 86_400_000;
const OLD = new Date(Date.now() - 200 * DAY);
const C = {
  asha: "c-cus-asha",
  bhavna: "c-cus-bhavna",
  chirag: "c-cus-chirag",
  deepa: "c-cus-deepa",
  esha: "c-cus-esha",
  farah: "c-cus-farah",
  zed: "c-cus-zed",
} as const;

let seq = 0;
async function sale(
  customerId: string | null,
  totalMinor: number,
  daysAgo: number,
  opts: { status?: "COMPLETED" | "VOIDED"; tenant?: "A" | "B" } = {},
) {
  seq += 1;
  const at = new Date(Date.now() - daysAgo * DAY);
  const b = opts.tenant === "B";
  return db.sale.create({
    data: {
      tenantId: b ? IDS.tenantB : IDS.tenantA,
      storeId: b ? IDS.storeB : IDS.storeA,
      cashierUserId: b ? IDS.ownerB : IDS.ownerA,
      idempotencyKey: `cus-${seq}`,
      billNumber: `CUS-${seq}`,
      customerId,
      status: opts.status ?? "COMPLETED",
      subtotalMinor: totalMinor,
      taxMinor: 0,
      totalMinor,
      paidMinor: totalMinor,
      completedAt: at,
      createdAt: at,
    },
    select: { id: true },
  });
}

let bhavnaRefunded = "";

beforeAll(async () => {
  await resetDatabase();
  await seedTwoTenants();
  const a = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
    id,
    tenantId: IDS.tenantA,
    name,
    createdAt: OLD,
    ...extra,
  });
  await db.customer.createMany({
    data: [
      a(C.asha, "Asha Big", { phone: "+919800000001", email: "asha@shop.test" }),
      a(C.bhavna, "Bhavna Frequent", { phone: "+919800000002", customerType: "WHOLESALE" }),
      a(C.chirag, "Chirag Voided", { phone: "+919800000003" }),
      a(C.deepa, "Deepa Inactive", { phone: "+919800000004", isActive: false }),
      a(C.esha, "Esha Lapsed", { phone: "+919800000005", customerType: "WHOLESALE" }),
      // Created now: the only "new" customer.
      { id: C.farah, tenantId: IDS.tenantA, name: "Farah Never", phone: "+919800000006" },
      { id: C.zed, tenantId: IDS.tenantB, name: "Zed Other", phone: "+919800000099", createdAt: OLD },
      // Tenant B also holds 20 more customers, for paging (21 > one page of 20).
      ...Array.from({ length: 20 }, (_, i) => ({
        tenantId: IDS.tenantB,
        name: `Bulk ${String(i).padStart(2, "0")}`,
        createdAt: OLD,
      })),
    ],
  });

  await sale(C.asha, 50_000, 5);
  await sale(C.bhavna, 10_000, 2);
  bhavnaRefunded = (await sale(C.bhavna, 10_000, 3)).id;
  await sale(C.bhavna, 10_000, 4);
  await sale(C.bhavna, 5_000, 100); // outside a 90-day window, but her first purchase
  await sale(C.chirag, 90_000, 2, { status: "VOIDED" });
  await sale(C.chirag, 1_000, 1);
  await sale(C.deepa, 200_000, 1);
  await sale(C.esha, 20_000, 45);
  await sale(null, 7_000, 1); // walk-in
  await sale(C.zed, 999_999, 1, { tenant: "B" });

  await db.saleReturn.createMany({
    data: [
      { tenantId: IDS.tenantA, storeId: IDS.storeA, originalSaleId: bhavnaRefunded, totalRefundMinor: 2_500, idempotencyKey: "ret-1" },
      {
        tenantId: IDS.tenantA,
        storeId: IDS.storeA,
        originalSaleId: bhavnaRefunded,
        totalRefundMinor: 1_000,
        status: "VOIDED",
        idempotencyKey: "ret-2",
      },
    ],
  });
});

afterAll(async () => {
  await resetDatabase();
});

describe("CUS-01 customer list", () => {
  it("each row carries completed purchases only (a voided bill is not a purchase)", async () => {
    const { rows, total } = await listCustomers({ tenantId: IDS.tenantA });
    expect(total).toBe(6);
    expect(rows.map((r) => r.name)).toEqual([
      "Asha Big",
      "Bhavna Frequent",
      "Chirag Voided",
      "Deepa Inactive",
      "Esha Lapsed",
      "Farah Never",
    ]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(C.bhavna)).toMatchObject({ purchaseCount: 4, totalSpentMinor: 35_000 });
    expect(byId.get(C.chirag)).toMatchObject({ purchaseCount: 1, totalSpentMinor: 1_000 });
    expect(byId.get(C.farah)).toMatchObject({ purchaseCount: 0, totalSpentMinor: 0, lastPurchaseAt: null });
    expect(byId.get(C.bhavna)!.lastPurchaseAt!.getTime()).toBeGreaterThan(Date.now() - 2 * DAY - 60_000);
  });

  it("searches name and email case-insensitively, and phone by digits", async () => {
    const names = async (query: string) => (await listCustomers({ tenantId: IDS.tenantA, query })).rows.map((r) => r.name);
    expect(await names("  aSHa ")).toEqual(["Asha Big"]);
    expect(await names("SHOP.TEST")).toEqual(["Asha Big"]);
    expect(await names("9800000002")).toEqual(["Bhavna Frequent"]);
    expect(await names("Zed")).toEqual([]);
  });

  it("the Active, Lapsed and New tabs follow purchase and creation dates", async () => {
    const names = async (cohort: "active" | "lapsed" | "new") =>
      (await listCustomers({ tenantId: IDS.tenantA, cohort })).rows.map((r) => r.name);
    expect(await names("active")).toEqual(["Asha Big", "Bhavna Frequent", "Chirag Voided", "Deepa Inactive"]);
    expect(await names("lapsed")).toEqual(["Esha Lapsed"]);
    expect(await names("new")).toEqual(["Farah Never"]);
  });

  it("pages by 20 and clamps a page past the end; another tenant's list is its own", async () => {
    const first = await listCustomers({ tenantId: IDS.tenantB });
    expect(first).toMatchObject({ total: 21, page: 1, pageCount: 2 });
    expect(first.rows).toHaveLength(20);
    const past = await listCustomers({ tenantId: IDS.tenantB, page: 99 });
    expect(past.page).toBe(2);
    expect(past.rows.map((r) => r.name)).toEqual(["Zed Other"]);
    expect(past.rows[0]).toMatchObject({ purchaseCount: 1, totalSpentMinor: 999_999 });
  });

  it("the summary tiles count real customers and bills attributed to them", async () => {
    expect(await getCustomerSummary({ tenantId: IDS.tenantA })).toEqual({
      total: 6,
      active: 5,
      repeat: 1, // Bhavna; Chirag's second bill was voided
      attributedSalesMinor: 50_000 + 35_000 + 1_000 + 200_000 + 20_000, // no walk-in, no voided bill
      attributedBills: 8,
      newThisMonth: 1,
    });
  });

  it("the analytics row ranks spend, counts customer types and new customers this month", async () => {
    const a = await getCustomerAnalytics({ tenantId: IDS.tenantA });
    expect(a.topBySpend).toEqual([
      { id: C.deepa, name: "Deepa Inactive", spentMinor: 200_000 },
      { id: C.asha, name: "Asha Big", spentMinor: 50_000 },
      { id: C.bhavna, name: "Bhavna Frequent", spentMinor: 35_000 },
      { id: C.esha, name: "Esha Lapsed", spentMinor: 20_000 },
      { id: C.chirag, name: "Chirag Voided", spentMinor: 1_000 },
    ]);
    expect(Object.fromEntries(a.segments.map((s) => [s.type, s.count]))).toEqual({ RETAIL: 4, WHOLESALE: 2 });
    expect(a.growth).toHaveLength(6);
    expect(a.growth.at(-1)!.count).toBe(1);
    expect(a.growth.reduce((n, m) => n + m.count, 0)).toBe(1);
  });
});

describe("CUS-01 profile and purchase history", () => {
  it("the profile lists recent bills newest first, voided ones marked, and totals completed ones", async () => {
    const d = await getCustomerDetail({ tenantId: IDS.tenantA, id: C.chirag });
    expect(d).toMatchObject({ purchaseCount: 1, totalSpentMinor: 1_000 });
    expect(d!.recentSales.map((s) => [s.totalMinor, s.status])).toEqual([
      [1_000, "COMPLETED"],
      [90_000, "VOIDED"],
    ]);
    expect(await getCustomerDetail({ tenantId: IDS.tenantB, id: C.chirag })).toBeNull();
  });

  it("history holds completed bills newest first, with completed refunds against them", async () => {
    const h = await getCustomerHistory({ tenantId: IDS.tenantA, customerId: C.bhavna });
    expect(h).toMatchObject({ page: 1, pages: 1, total: 4, refundCount: 1, refundedMinor: 2_500 });
    expect(h.sales.map((s) => s.totalMinor)).toEqual([10_000, 10_000, 10_000, 5_000]);
    const times = h.sales.map((s) => s.completedAt.getTime());
    expect([...times].sort((x, y) => y - x)).toEqual(times);
    expect(h.sales.find((s) => s.id === bhavnaRefunded)!.refundedMinor).toBe(2_500);
    expect(h.sales.filter((s) => s.id !== bhavnaRefunded).every((s) => s.refundedMinor === 0)).toBe(true);

    const chirag = await getCustomerHistory({ tenantId: IDS.tenantA, customerId: C.chirag });
    expect(chirag.total).toBe(1);
    expect((await getCustomerHistory({ tenantId: IDS.tenantB, customerId: C.bhavna })).total).toBe(0);
  });
});

describe("CUS-03 top customers", () => {
  it("ranks by spend in the window, leaving out voided bills, walk-ins and inactive customers", async () => {
    const top = await getTopCustomers({ tenantId: IDS.tenantA, days: 90 });
    expect(top.rows.map((r) => [r.rank, r.name, r.totalSpentMinor, r.totalBills])).toEqual([
      [1, "Asha Big", 50_000, 1],
      [2, "Bhavna Frequent", 30_000, 3],
      [3, "Esha Lapsed", 20_000, 1],
      [4, "Chirag Voided", 1_000, 1],
    ]);
    expect(top).toMatchObject({
      windowDays: 90,
      metric: "spend",
      totalAttributedRevenueMinor: 101_000,
      totalAttributedBills: 6,
      totalActiveCustomers: 4,
    });
    const bhavna = top.rows.find((r) => r.id === C.bhavna)!;
    expect(bhavna.avgBasketMinor).toBe(10_000);
    // First purchase is all-time (100 days ago), not the window's.
    expect(bhavna.firstPurchaseAt!.getTime()).toBeLessThan(Date.now() - 99 * DAY);
  });

  it("ranks by visits when asked: most bills first, spend breaks a tie", async () => {
    const top = await getTopCustomers({ tenantId: IDS.tenantA, days: 90, metric: "visits" });
    expect(top.rows.map((r) => r.name)).toEqual(["Bhavna Frequent", "Asha Big", "Esha Lapsed", "Chirag Voided"]);
  });

  it("a shorter window drops older bills; the limit cuts rows but not the totals", async () => {
    const top30 = await getTopCustomers({ tenantId: IDS.tenantA, days: 30, limit: 2 });
    expect(top30.rows.map((r) => r.name)).toEqual(["Asha Big", "Bhavna Frequent"]);
    expect(top30).toMatchObject({ totalAttributedRevenueMinor: 81_000, totalAttributedBills: 5, totalActiveCustomers: 3 });
  });

  it("is tenant-scoped, and only the four offered windows are accepted", async () => {
    const b = await getTopCustomers({ tenantId: IDS.tenantB, days: 365 });
    expect(b.rows.map((r) => r.name)).toEqual(["Zed Other"]);
    expect([30, 90, 180, 365].every(isTopCustomerWindow)).toBe(true);
    expect([0, 7, 60, 366, Number.NaN].some(isTopCustomerWindow)).toBe(false);
  });
});
