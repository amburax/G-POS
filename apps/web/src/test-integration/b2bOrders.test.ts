import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { convertLeadToOrder, createLead } from "@/server/b2b/leads";
import { COMMERCE_IDS, IDS, db, resetDatabase, seedCommerce, seedTwoTenants } from "./db";

/**
 * B2B-02 (B2B orders screen: app/(app)/b2b/orders). The screen lists orders made by converting a
 * lead, read straight from the database by tenant and the "-B2B-" order number. This file checks
 * the conversion end to end and that the screen's query sees exactly this tenant's B2B orders; the
 * page itself is rendered in src/test/b2bOrdersPage.test.tsx.
 *
 * Lead create / move / isolation are covered in leads.test.ts and the other-tenant store refusal
 * in src/test/leadConvertTenantScope.test.ts; not repeated here.
 */

beforeEach(async () => {
  await resetDatabase();
  await seedTwoTenants();
  await seedCommerce();
  await db.uom.createMany({
    data: [
      { tenantId: IDS.tenantA, code: "PCS", name: "Pieces" },
      { tenantId: IDS.tenantB, code: "PCS", name: "Pieces" },
    ],
  });
});

afterAll(async () => {
  await resetDatabase();
});

const owner = { tenantId: IDS.tenantA, actorUserId: IDS.ownerA };

async function lead(company: string, phone: string | null = null, tenant: "A" | "B" = "A") {
  const res = await createLead({
    tenantId: tenant === "A" ? IDS.tenantA : IDS.tenantB,
    actorUserId: tenant === "A" ? IDS.ownerA : IDS.ownerB,
    input: { company, contactName: "Ravi Mehta", phone, city: "Jaipur", stage: "QUALIFIED" },
  });
  if (res.status !== "ok") throw new Error(`lead failed: ${res.status}`);
  return res.lead.id;
}

/** The orders screen's own query (b2b/orders/page.tsx). */
const screenOrders = (tenantId: string) =>
  db.order.findMany({
    where: { tenantId, orderNumber: { contains: "-B2B-" } },
    include: { customer: { select: { name: true, phone: true } }, items: true, addresses: true },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

describe("B2B-02 converting a lead into a wholesale order", () => {
  it("makes a draft B2B order for a new trade customer, marks the lead won and audits it", async () => {
    const leadId = await lead("Mehta Garments", "+919811111111");
    const res = await convertLeadToOrder({ ...owner, leadId });
    expect(res).toMatchObject({ status: "ok", orderNumber: expect.stringMatching(/^SA-B2B-\d{6}$/) });
    if (res.status !== "ok") return;

    const order = await db.order.findFirstOrThrow({
      where: { tenantId: IDS.tenantA, orderNumber: res.orderNumber },
      include: { addresses: true, items: true, customer: true },
    });
    expect(order).toMatchObject({ status: "DRAFT", storeId: IDS.storeA, customerId: res.customerId, currency: "INR" });
    expect(order.customer).toMatchObject({ name: "Mehta Garments", phone: "+919811111111" });
    expect(order.addresses).toMatchObject([
      { type: "BILLING", line1: "Mehta Garments", city: "Jaipur", contactName: "Ravi Mehta", contactPhone: "+919811111111" },
    ]);
    expect(order.subtotalMinor).toBe(order.items.reduce((n, i) => n + i.lineTotalMinor, 0));
    expect(order.items.every((i) => Number.isInteger(i.unitPriceMinor) && i.tenantId === IDS.tenantA)).toBe(true);

    expect((await db.lead.findUniqueOrThrow({ where: { id: leadId } })).stage).toBe("WON");
    expect(await db.auditLog.count({ where: { action: "lead.converted_to_order", tenantId: IDS.tenantA } })).toBe(1);
  });

  it("links an existing customer with the lead's phone instead of creating a duplicate", async () => {
    const leadId = await lead("Customer A Traders", "+919000000001"); // seedCommerce's Customer A
    const res = await convertLeadToOrder({ ...owner, leadId });
    expect(res).toMatchObject({ status: "ok", customerId: COMMERCE_IDS.customerA });
    expect(await db.customer.count({ where: { tenantId: IDS.tenantA } })).toBe(1);
  });

  it("converting the same lead twice never makes a second order", async () => {
    const leadId = await lead("Twice Textiles");
    const first = await convertLeadToOrder({ ...owner, leadId });
    if (first.status !== "ok") throw new Error("first conversion failed");
    const again = await convertLeadToOrder({ ...owner, leadId }).catch(() => ({ status: "threw" as const }));
    expect(again.status).not.toBe("ok");
    expect(await db.order.count({ where: { tenantId: IDS.tenantA } })).toBe(1);
    // The refused attempt gives its number back: the next conversion takes the very next one.
    const next = await convertLeadToOrder({ ...owner, leadId: await lead("Next Ltd") });
    const seq = (n: string) => Number(n.slice(-6));
    expect(next.status === "ok" && seq(next.orderNumber)).toBe(seq(first.orderNumber) + 1);
  });

  it("another tenant can't convert this tenant's lead", async () => {
    const leadId = await lead("Private Lead");
    expect(await convertLeadToOrder({ tenantId: IDS.tenantB, actorUserId: IDS.ownerB, leadId })).toEqual({
      status: "error",
      reason: "Lead not found.",
    });
    expect(await db.order.count()).toBe(0);
    expect((await db.lead.findUniqueOrThrow({ where: { id: leadId } })).stage).toBe("QUALIFIED");
  });
});

describe("B2B-02 what the orders screen lists", () => {
  it("only this tenant's B2B orders, newest first, never its ordinary sales orders", async () => {
    await convertLeadToOrder({ ...owner, leadId: await lead("First Co") });
    await new Promise((r) => setTimeout(r, 5));
    await convertLeadToOrder({ ...owner, leadId: await lead("Second Co") });
    await convertLeadToOrder({ tenantId: IDS.tenantB, actorUserId: IDS.ownerB, leadId: await lead("B Co", null, "B") });
    await db.order.create({
      data: {
        tenantId: IDS.tenantA,
        storeId: IDS.storeA,
        orderNumber: "SA-SO-000009",
        status: "DRAFT",
        currency: "INR",
        subtotalMinor: 0,
        idempotencyKey: "plain-order",
        createdByUserId: IDS.ownerA,
      },
    });

    const rows = await screenOrders(IDS.tenantA);
    expect(rows.map((o) => o.customer?.name)).toEqual(["Second Co", "First Co"]);
    expect(rows.every((o) => o.orderNumber.startsWith("SA-B2B-"))).toBe(true);
    const b = await screenOrders(IDS.tenantB);
    expect(b.map((o) => o.customer?.name)).toEqual(["B Co"]);
  });
});
