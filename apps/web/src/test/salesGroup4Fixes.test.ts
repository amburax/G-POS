import { describe, expect, it, vi } from "vitest";

describe("Sales Group 4 fixes — unit checks", () => {
  it("getReturnDetail returns shop address, storeCode, storeGstin and amburaxExchangeId for Credit Note printing", async () => {
    const findFirst = vi.fn(async () => ({
      id: "ret-1",
      status: "COMPLETED",
      totalRefundMinor: 50000,
      reason: "Size swap",
      createdAt: new Date("2027-01-01T10:00:00Z"),
      erpSyncStatus: "PENDING",
      erpInvoiceId: null,
      originalSaleId: "sale-1",
      amburaxExchangeId: "EXC-1",
      originalSale: {
        billNumber: "MAIN-000100",
        tenant: { taxId: "29ABCDE1234F1Z5" },
        store: {
          name: "Main Store",
          code: "MAIN",
          addressLine: "12 MG Road",
          city: "Bengaluru",
          state: "Karnataka",
          postalCode: "560001",
        },
      },
      items: [],
      payments: [],
    }));
    vi.doMock("@/server/db", () => ({ db: { saleReturn: { findFirst } } }));

    const { getReturnDetail } = await import("@/server/sales/returnQueries");
    const detail = await getReturnDetail({ tenantId: "t1", saleId: "sale-1", returnId: "ret-1" });

    expect(detail?.storeGstin).toBe("29ABCDE1234F1Z5");
    expect(detail?.storeAddress).toContain("12 MG Road");
    expect(detail?.amburaxExchangeId).toBe("EXC-1");
    vi.doUnmock("@/server/db");
  });

  it("getSaleDetail includes customer.id for Customer Purchase History links", async () => {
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
      customer: { id: "cust-99", name: "Aarav", phone: "9876543210", gstin: null },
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

    expect(detail?.customer?.id).toBe("cust-99");
    vi.doUnmock("@/server/db");
  });
});
