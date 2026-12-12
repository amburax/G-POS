import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockSaleUpdate,
  mockSalePaymentUpdateMany,
  mockKhataFindMany,
  mockKhataCreate,
  mockAuditLogCreate,
  mockDb,
  mockTx,
} = vi.hoisted(() => {
  const mockSaleUpdate = vi.fn();
  const mockSalePaymentUpdateMany = vi.fn();
  const mockKhataFindMany = vi.fn();
  const mockKhataCreate = vi.fn();
  const mockAuditLogCreate = vi.fn();

  const mockTx: any = {
    sale: { update: mockSaleUpdate },
    salePayment: { updateMany: mockSalePaymentUpdateMany },
    khataReceivableEntry: {
      findMany: mockKhataFindMany,
      create: mockKhataCreate,
    },
  };

  const mockDb: any = {
    sale: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: any) => Promise<unknown>) => fn(mockTx)),
  };

  return {
    mockSaleUpdate,
    mockSalePaymentUpdateMany,
    mockKhataFindMany,
    mockKhataCreate,
    mockAuditLogCreate,
    mockDb,
    mockTx,
  };
});

vi.mock("@/server/db", () => ({ db: mockDb }));
vi.mock("@/server/identity/audit", () => ({
  writeAuditLog: vi.fn(),
  writeAuditLogTx: vi.fn((_tx, params) => mockAuditLogCreate(params)),
}));
vi.mock("@/server/events/outbox", () => ({ enqueueOutboxEvent: vi.fn(async () => {}) }));
vi.mock("@/server/inventory/stockLedger", () => ({ applyStockMovement: vi.fn(async () => {}) }));
vi.mock("@/server/identity/approvalPin", () => ({ verifyApprovalPin: vi.fn() }));

const { cancelSale } = await import("@/server/sales/saleCancelService");

describe("Workstream B4: Khata Void Reversal on Credit Sale Cancellation", () => {
  const owner = { userId: "u-owner", tenantRole: "OWNER" as const, membershipRole: null };

  beforeEach(() => {
    vi.clearAllMocks();
    mockSaleUpdate.mockResolvedValue({ id: "sale-credit-1", status: "VOIDED" });
  });

  it("creates immutable CREDIT_REVERSAL entry for active Udhar receivable entries", async () => {
    const saleId = "sale-credit-1";
    mockDb.sale.findUnique.mockResolvedValueOnce({
      id: saleId,
      tenantId: "t-1",
      storeId: "store-1",
      status: "COMPLETED",
      completedAt: new Date(),
      items: [{ id: "line-1", variantId: "v-1", quantity: 1 }],
      payments: [{ method: "ON_ACCOUNT", amountMinor: 50000 }],
      returns: [],
    });

    const originalCreditEntry = {
      id: "kre-original-123",
      tenantId: "t-1",
      companyId: "comp-1",
      customerId: "cust-1",
      creditAccountId: "acc-1",
      currency: "INR",
      entryType: "DEBIT_CREDIT_SALE",
      amountMinor: 50000,
      saleId,
    };

    mockKhataFindMany.mockResolvedValueOnce([originalCreditEntry]);

    const result = await cancelSale({
      tenantId: "t-1",
      storeId: "store-1",
      saleId,
      actor: owner,
      reason: "customer requested cancellation",
    });

    expect(result.ok).toBe(true);

    // Verify reversal record created with parent pointer
    expect(mockKhataCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: "t-1",
        companyId: "comp-1",
        customerId: "cust-1",
        creditAccountId: "acc-1",
        currency: "INR",
        entryType: "CREDIT_REVERSAL",
        amountMinor: 50000,
        saleId,
        reversalOfId: "kre-original-123",
      }),
    });

    // Verify transactional audit log boundary (Task B5)
    expect(mockAuditLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "sale.cancelled",
        metadata: expect.objectContaining({
          saleId,
        }),
      }),
    );
  });
});
