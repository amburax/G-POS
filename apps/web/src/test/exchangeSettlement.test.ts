import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockDb,
  mockTx,
  mockSaleReturnCreate,
  mockStockMovementCreate,
  mockAuditLogTx,
  mockCreateSale,
} = vi.hoisted(() => {
  const mockSaleReturnCreate = vi.fn();
  const mockStockMovementCreate = vi.fn();
  const mockAuditLogTx = vi.fn();
  const mockCreateSale = vi.fn();

  const mockTx: any = {
    saleReturn: { create: mockSaleReturnCreate },
  };

  const mockDb: any = {
    sale: { findUnique: vi.fn(), findFirst: vi.fn() },
    saleReturn: { findUnique: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: any) => Promise<unknown>) => fn(mockTx)),
  };

  return {
    mockDb,
    mockTx,
    mockSaleReturnCreate,
    mockStockMovementCreate,
    mockAuditLogTx,
    mockCreateSale,
  };
});

vi.mock("@/server/db", () => ({ db: mockDb }));
vi.mock("@/server/identity/audit", () => ({
  writeAuditLog: vi.fn(async () => {}),
  writeAuditLogTx: mockAuditLogTx,
}));
vi.mock("@/server/events/outbox", () => ({ enqueueOutboxEvent: vi.fn(async () => {}) }));
vi.mock("@/server/inventory/stockLedger", () => ({
  applyStockMovement: vi.fn(async () => {}),
}));
vi.mock("@/server/sales/saleService", () => ({
  createSale: mockCreateSale,
}));

const { processExchange } = await import("@/server/sales/exchangeService");

describe("Workstream B3: Exchange Settlement Netting and Transactional Boundaries", () => {
  const manager = { userId: "mgr-1", tenantRole: "STAFF" as const, membershipRole: "STORE_MANAGER" };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calculates exact return credit and computes net difference against replacement sale", async () => {
    // Original sale: 2 shirts @ Rs 500 each = Rs 1000 total (100,000 minor)
    mockDb.sale.findUnique.mockResolvedValueOnce({
      id: "sale-original-1",
      tenantId: "tenant-1",
      storeId: "store-1",
      status: "COMPLETED",
      customerId: "cust-1",
      items: [
        {
          id: "item-1",
          variantId: "v-shirt-m",
          quantity: 2,
          lineTotalMinor: 100_000,
          nameSnapshot: "Linen Shirt - M",
        },
      ],
      returns: [],
    });

    mockSaleReturnCreate.mockResolvedValueOnce({
      id: "ret-exc-1",
      totalRefundMinor: 50_000,
    });

    // Replacement sale: 1 shirt - L @ Rs 700 (70,000 minor)
    mockCreateSale.mockResolvedValueOnce({
      status: "ok",
      sale: {
        id: "sale-replacement-1",
        totalMinor: 70_000,
      },
    });

    const result = await processExchange({
      tenantId: "tenant-1",
      storeId: "store-1",
      originalSaleId: "sale-original-1",
      actor: manager,
      returnItems: [{ originalSaleItemId: "item-1", quantity: 1 }], // returning 1 shirt = Rs 500 credit (50,000 minor)
      newLines: [{ variantId: "v-shirt-l", quantity: 1 }],
      settlement: { method: "CASH" },
      reason: "size swap to L",
      idempotencyKey: "exc-key-100",
    });

    expect(result.returnCreditMinor).toBe(50_000);
    expect(result.newSaleTotalMinor).toBe(70_000);
    expect(result.netDifferenceMinor).toBe(20_000); // Customer pays Rs 200 difference

    // Verify transactional audit log boundary (Task B5)
    expect(mockAuditLogTx).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({
        action: "sale.exchanged",
        metadata: expect.objectContaining({
          returnCreditMinor: 50_000,
          newSaleTotalMinor: 70_000,
          netDifferenceMinor: 20_000,
          settlementMethod: "CASH",
        }),
      }),
    );
  });

  it("rejects cross-store exchange attempts", async () => {
    mockDb.sale.findUnique.mockResolvedValueOnce({
      id: "sale-store-b",
      tenantId: "tenant-1",
      storeId: "store-b",
      status: "COMPLETED",
      items: [],
      returns: [],
    });

    await expect(
      processExchange({
        tenantId: "tenant-1",
        storeId: "store-a",
        originalSaleId: "sale-store-b",
        actor: manager,
        returnItems: [{ originalSaleItemId: "item-1", quantity: 1 }],
        newLines: [{ variantId: "v-new", quantity: 1 }],
        settlement: { method: "CASH" },
        reason: "wrong store exchange",
        idempotencyKey: "cross-store-probe",
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Cross-store exchanges are not permitted.",
    });
  });
});
