import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";

/**
 * B2B-02: the B2B orders screen (b2b/orders) and its packing slip (b2b/orders/[id]) read orders
 * straight from the database. This checks they ask only for the viewer's tenant, list what they
 * get, and treat another tenant's order id as not found. Conversion itself is tested against
 * PostgreSQL in src/test-integration/b2bOrders.test.ts.
 */

const resolvePosContext = vi.fn();
const db = { order: { findMany: vi.fn(), findFirst: vi.fn() } };

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "token" }) }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/link", () => ({ default: (p: { href: string; children: ReactNode }) => <a href={p.href}>{p.children}</a> }));
vi.mock("@/server/sales/posContext", () => ({ resolvePosContext }));
vi.mock("@/server/db", () => ({ db }));
vi.mock("@/app/(app)/b2b/orders/[id]/PrintTrigger", () => ({ PrintTrigger: () => null }));

const { default: OrdersPage } = await import("@/app/(app)/b2b/orders/page");
const { default: OrderDetailPage } = await import("@/app/(app)/b2b/orders/[id]/page");

const order = {
  id: "o1",
  orderNumber: "SA-B2B-000002",
  createdAt: new Date("2026-12-20T10:00:00Z"),
  status: "DRAFT",
  subtotalMinor: 1_234_500,
  currency: "INR",
  customer: { name: "Mehta Garments", phone: "+919811111111", email: null },
  items: [
    {
      id: "i1",
      quantity: 10,
      unitPriceMinor: 123_450,
      lineTotalMinor: 1_234_500,
      skuSnapshot: "A-SHIRT-M",
      nameSnapshot: "Wholesale Lot: A-SHIRT-M",
      uomCodeSnapshot: "PCS",
      variant: { sku: "A-SHIRT-M", size: "M", colour: "White", product: { name: "A Shirt" } },
    },
  ],
  addresses: [
    { type: "BILLING", line1: "Mehta Garments", line2: null, city: "Jaipur", state: "RJ", postalCode: "302001", country: "India", contactName: "Ravi", contactPhone: "+919811111111" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  resolvePosContext.mockResolvedValue({
    status: "ok",
    context: { tenantId: "t1", userId: "u1", tenantRole: "OWNER", membershipRole: null, storeId: "s1", storeName: "Store A" },
  });
});

describe("B2B orders screen", () => {
  it("lists this tenant's B2B orders with customer, units and amount", async () => {
    db.order.findMany.mockResolvedValue([order]);
    const html = renderToStaticMarkup(await OrdersPage());
    expect(db.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: "t1", orderNumber: { contains: "-B2B-" } } }),
    );
    expect(html).toContain("SA-B2B-000002");
    expect(html).toContain("Mehta Garments");
    expect(html).toContain("10 pcs");
    expect(html).toContain("12,345.00");
    expect(html).toContain('href="/b2b/orders/o1"');
  });

  it("shows the empty state with a way to the pipeline", async () => {
    db.order.findMany.mockResolvedValue([]);
    const html = renderToStaticMarkup(await OrdersPage());
    expect(html).toContain("No B2B Wholesale Orders Yet");
    expect(html).toContain('href="/b2b"');
  });

  it("sends a signed-out visitor to sign in", async () => {
    resolvePosContext.mockResolvedValue({ status: "unauthorized" });
    await expect(OrdersPage()).rejects.toThrow("REDIRECT /auth/login");
    expect(db.order.findMany).not.toHaveBeenCalled();
  });

  it("the packing slip looks the order up within the tenant, and another tenant's id is not found", async () => {
    db.order.findFirst.mockResolvedValue(order);
    const html = renderToStaticMarkup(await OrderDetailPage({ params: Promise.resolve({ id: "o1" }) }));
    expect(db.order.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "o1", tenantId: "t1" } }));
    expect(html).toContain("SA-B2B-000002");

    db.order.findFirst.mockResolvedValue(null);
    await expect(OrderDetailPage({ params: Promise.resolve({ id: "other" }) })).rejects.toThrow("NOT_FOUND");
  });
});
