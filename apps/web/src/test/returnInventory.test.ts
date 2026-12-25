import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockDb, mockTx, mockQueryRaw, mockStockMovementCreate, mockSaleReturnCreate, mockSaleReturnItemAggregate, mockAuditLogCreate } = vi.hoisted(() => {
  const mockQueryRaw = vi.fn();
  const mockStockMovementCreate = vi.fn();
  const mockSaleReturnCreate = vi.fn();
  const mockSaleReturnItemAggregate = vi.fn();
  const mockAuditLogCreate = vi.fn();

  const mockTx: any = {
    $queryRaw: mockQueryRaw,
    saleReturn: {
      create: mockSaleReturnCreate,
    },
    saleReturnItem: {
      aggregate: mockSaleReturnItemAggregate,
    },
    stockMovement: {
      create: mockStockMovementCreate,
    },
    auditLog: {
      create: mockAuditLogCreate,
    },
  };

  const mockDb: any = {
    saleReturn: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
    },
    sale: {
      findUnique: vi.fn(),
    },
    posSession: {
      findFirst: vi.fn().mockResolvedValue({ storeId: "store-1", closedAt: null, cashierUserId: "mgr-1" }),
    },
    $transaction: vi.fn((fn: (tx: any) => Promise<any>) => fn(mockTx)),
  };

  return { mockDb, mockTx, mockQueryRaw, mockStockMovementCreate, mockSaleReturnCreate, mockSaleReturnItemAggregate, mockAuditLogCreate };
});

vi.mock("@/server/db", () => ({ db: mockDb }));
vi.mock("@/server/identity/audit", () => ({
  writeAuditLog: vi.fn(),
  writeAuditLogTx: vi.fn((_tx, params) => mockAuditLogCreate(params)),
}));
vi.mock("@/server/events/outbox", () => ({
  enqueueOutboxEvent: vi.fn(),
}));
vi.mock("@/server/loyalty/loyalty", () => ({
  onReturnCompleted: vi.fn(),
}));
vi.mock("@/server/pos/cashRegister", () => ({
  canHandleCash: vi.fn().mockResolvedValue(true),
  expectedDrawerCash: vi.fn(),
}));

const { createReturn } = await import("@/server/sales/returnService");

describe("Workstream B2: Return Inventory Stock & Isolation", () => {
  const manager = { userId: "mgr-1", tenantRole: "STAFF" as const, membershipRole: "STORE_MANAGER" };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates stock_levels projection and inserts stockMovement with balanceAfter", async () => {
    const saleId = "sale-100";
    const variantId = "var-shirt-blue";

    mockDb.sale.findUnique.mockResolvedValueOnce({
      id: saleId,
      tenantId: "t-1",
      storeId: "store-1",
      status: "COMPLETED",
      totalMinor: 100000,
      currencySnapshot: "INR",
      items: [
        {
          id: "item-1",
          variantId,
          nameSnapshot: "Blue Shirt",
          quantity: 2,
          lineTotalMinor: 100000,
          lineDiscountMinor: 0,
        },
      ],
      payments: [{ method: "CARD", amountMinor: 100000 }],
    });

    mockSaleReturnItemAggregate.mockResolvedValueOnce({
      _sum: { quantity: 0 },
    });

    // Mock stock_levels atomic increment returning post-increment balance = 11
    mockQueryRaw.mockResolvedValueOnce([{ quantity: 11 }]);
    // D-10: what is still owed on the bill. Not on the receivable ledger, and nothing owed.
    mockQueryRaw.mockResolvedValueOnce([]);
    mockQueryRaw.mockResolvedValueOnce([{ owed: 0 }]);

    mockSaleReturnCreate.mockResolvedValueOnce({
      id: "ret-101",
      items: [{ id: "ri-1" }],
      payments: [{ id: "rp-1" }],
    });

    const res = await createReturn({
      tenantId: "t-1",
      storeId: "store-1",
      actor: manager,
      originalSaleId: saleId,
      idempotencyKey: "ret-key-101",
      reason: "size mismatch",
      items: [{ originalSaleItemId: "item-1", quantity: 1 }],
      refundPayments: [{ method: "CARD", amountMinor: 50000 }],
    });

    expect(res.duplicate).toBe(false);
    expect(res.saleReturn.id).toBe("ret-101");

    // Verify stock_levels was incremented (once), then the bill's udhar was read (ledger, fallback)
    expect(mockQueryRaw).toHaveBeenCalledTimes(3);

    // Verify stockMovement was created with balanceAfter = 11
    expect(mockStockMovementCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          variantId,
          type: "RETURN",
          quantityDelta: 1,
          balanceAfter: 11,
          referenceType: "SALE_RETURN",
        }),
      }),
    );

    // Verify transactional audit log boundary (Task B5)
    expect(mockAuditLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "SaleReturnCreated",
        metadata: expect.objectContaining({
          returnId: "ret-101",
          saleId,
        }),
      }),
    );
  });

  it("returns uniform NOT_FOUND on foreign tenant bills to eliminate BOLA oracle (AMB-SEC-04)", async () => {
    mockDb.sale.findUnique.mockResolvedValueOnce({
      id: "sale-foreign",
      tenantId: "tenant-attacker",
      storeId: "store-1",
      status: "COMPLETED",
      items: [],
      payments: [],
    });

    await expect(
      createReturn({
        tenantId: "tenant-victim",
        storeId: "store-1",
        actor: manager,
        originalSaleId: "sale-foreign",
        idempotencyKey: "probe-key",
        items: [{ originalSaleItemId: "item-1", quantity: 1 }],
        refundPayments: [],
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Original sale not found.",
    });
  });

  it("prevents duplicate returns exceeding sold quantity", async () => {
    mockDb.sale.findUnique.mockResolvedValueOnce({
      id: "sale-qty-check",
      tenantId: "t-1",
      storeId: "store-1",
      status: "COMPLETED",
      totalMinor: 50000,
      items: [
        {
          id: "item-qty",
          variantId: "v-1",
          quantity: 2,
          lineTotalMinor: 50000,
          lineDiscountMinor: 0,
        },
      ],
      payments: [{ method: "CASH", amountMinor: 50000 }],
    });

    // 2 already returned previously
    mockSaleReturnItemAggregate.mockResolvedValueOnce({
      _sum: { quantity: 2 },
    });

    await expect(
      createReturn({
        tenantId: "t-1",
        storeId: "store-1",
        actor: manager,
        originalSaleId: "sale-qty-check",
        idempotencyKey: "over-return-key",
        items: [{ originalSaleItemId: "item-qty", quantity: 1 }],
        refundPayments: [{ method: "CASH", amountMinor: 25000 }],
        posSessionId: "pos-1",
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Return quantity exceeds originally sold quantity.",
    });
  });
});
