import { describe, expect, it, vi } from "vitest";
import { computeChillarSaverSuggestions, computeSmartTenders } from "@/lib/cashChangeAssistant";

describe("POS Group 2 fixes — unit checks", () => {
  it("formats Chillar Saver and Smart Tender amounts >= 1,000 with Indian grouping", () => {
    const chillar = computeChillarSaverSuggestions(258800, "en");
    expect(chillar.some((s) => s.label === "Ask ₹2,608")).toBe(true);

    const smart = computeSmartTenders(185000, "en");
    expect(smart[0]?.label).toBe("Exact ₹1,850");
    expect(smart.some((s) => s.label === "₹2,000")).toBe(true);
  });

  it("listHeldBills selects variant priceMinor so RetrieveBillModal never computes NaN", async () => {
    const findMany = vi.fn(async () => []);
    vi.doMock("@/server/db", () => ({
      db: {
        heldBill: { findMany },
      },
    }));

    const { listHeldBills } = await import("@/server/sales/heldBillService");
    await listHeldBills({ tenantId: "t1", storeId: "s1" });

    expect(findMany).toHaveBeenCalledTimes(1);
    const arg = (findMany.mock.calls as unknown[][])[0]?.[0] as {
      include?: { items?: { include?: { variant?: { select?: Record<string, boolean> } } } };
    };
    expect(arg.include?.items?.include?.variant?.select?.priceMinor).toBe(true);
    vi.doUnmock("@/server/db");
  });

  it("getSaleDetail selects tenant taxId and returns storeGstin on receipts", async () => {
    const findFirstSale = vi.fn(async () => ({
      id: "sale-1",
      billNumber: "B-001",
      createdAt: new Date("2027-01-01T10:00:00Z"),
      completedAt: new Date("2027-01-01T10:00:00Z"),
      status: "COMPLETED",
      erpSyncStatus: "PENDING",
      erpInvoiceId: null,
      subtotalMinor: 9524,
      discountMinor: 0,
      discountReason: null,
      discountAuthorisedByUserId: null,
      taxMinor: 476,
      totalMinor: 10000,
      paidMinor: 10000,
      store: {
        name: "Main Store",
        code: "MAIN",
        addressLine: "12 MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        postalCode: "560001",
      },
      tenant: { taxId: "29ABCDE1234F1Z5" },
      cashier: { name: "Owner" },
      customer: null,
      posSession: null,
      items: [],
      payments: [],
    }));
    vi.doMock("@/server/db", () => ({
      db: {
        sale: { findFirst: findFirstSale },
        user: { findFirst: vi.fn(async () => null) },
      },
    }));

    const { getSaleDetail } = await import("@/server/sales/saleQueries");
    const detail = await getSaleDetail({ tenantId: "t1", saleId: "sale-1" });

    expect(detail?.storeGstin).toBe("29ABCDE1234F1Z5");
    vi.doUnmock("@/server/db");
  });
});
