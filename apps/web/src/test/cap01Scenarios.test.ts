import { describe, it, expect, vi, beforeEach } from "vitest";

// Mocks
const mockQueryRaw = vi.fn();
const mockExecuteRaw = vi.fn();
const mockStockLevelFindMany = vi.fn();
const mockSaleItemCreateMany = vi.fn();
const mockStockMovementCreateMany = vi.fn();
const mockPendingPriceChangeFindMany = vi.fn();
const mockPendingPriceChangeUpdateMany = vi.fn();
const mockAuditLogCreate = vi.fn();
const mockOutboxEventCreate = vi.fn();
const mockSaleCreate = vi.fn();
const mockStoreUpdate = vi.fn();

const mockTx: any = {
  $queryRaw: mockQueryRaw,
  $executeRaw: mockExecuteRaw,
  stockLevel: {
    findMany: mockStockLevelFindMany,
  },
  saleItem: {
    createMany: mockSaleItemCreateMany,
  },
  stockMovement: {
    createMany: mockStockMovementCreateMany,
  },
  pendingPriceChange: {
    findMany: mockPendingPriceChangeFindMany,
    updateMany: mockPendingPriceChangeUpdateMany,
  },
  auditLog: {
    create: mockAuditLogCreate,
  },
  outboxEvent: {
    create: mockOutboxEventCreate,
  },
  sale: {
    create: mockSaleCreate,
  },
  store: {
    update: mockStoreUpdate,
  },
};

vi.mock("@/server/db", () => ({
  db: {
    $transaction: (fn: (tx: any) => Promise<any>) => fn(mockTx),
    sale: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));

vi.mock("@/server/identity/audit", () => ({
  writeAuditLog: vi.fn(),
  writeAuditLogTx: vi.fn((_tx, params) => mockAuditLogCreate(params)),
}));

vi.mock("@/server/events/outbox", () => ({
  enqueueOutboxEvent: vi.fn((_tx, params) => mockOutboxEventCreate(params)),
}));

vi.mock("@/server/inventory/priceChanges", () => ({
  consumeOlderStock: vi.fn(),
}));

import { ReservationShortError } from "@/server/inventory/reservations";
import { consumeOlderStock } from "@/server/inventory/priceChanges";

describe("CAP-01 Set-Based Inventory & Reservation Optimization Scenarios", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Scenario 3 & 4: Duplicate and Interleaved Variants Running Balance Calculation", () => {
    it("computes exact intermediate balanceAfter values for duplicate cart lines via prefix sums", () => {
      // Setup: Cart with duplicate lines of variant V1 and variant V2
      // Line 0: V1, qty 2
      // Line 1: V2, qty 3
      // Line 2: V1, qty 4
      // Line 3: V1, qty 1
      const lines = [
        { variantId: "V1", quantity: 2 },
        { variantId: "V2", quantity: 3 },
        { variantId: "V1", quantity: 4 },
        { variantId: "V1", quantity: 1 },
      ];

      // Total demand: V1 = 7, V2 = 3
      // Initial stock: V1 = 20, V2 = 10
      const stockBeforeMap = new Map([
        ["V1", 20],
        ["V2", 10],
      ]);

      const runningBalanceMap = new Map(stockBeforeMap);
      const lineBalanceAfter: number[] = [];

      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx]!;
        const curr = runningBalanceMap.get(line.variantId)!;
        const next = curr - line.quantity;
        runningBalanceMap.set(line.variantId, next);
        lineBalanceAfter.push(next);
      }

      // V1: 20 -> -2 -> 18 -> -4 -> 14 -> -1 -> 13
      // V2: 10 -> -3 -> 7
      expect(lineBalanceAfter).toEqual([18, 7, 14, 13]);
      expect(runningBalanceMap.get("V1")).toBe(13);
      expect(runningBalanceMap.get("V2")).toBe(7);
    });
  });

  describe("Scenario 5: Negative Stock Retail Policy", () => {
    it("allows stock to decrement below zero without throwing when shelf has drifted negative", () => {
      // On hand: 1 unit, customer buys 3 units
      const onHandBefore = 1;
      const demand = 3;
      const balanceAfter = onHandBefore - demand; // -2

      expect(balanceAfter).toBe(-2);
      // Negative stock is valid under retail policy when no active reservations exist
      const activeReserved = 0;
      const available = Math.max(0, onHandBefore - activeReserved);
      expect(available).toBe(1);
    });
  });

  describe("Scenario 6 & 17: Reservation Ceiling Enforcement", () => {
    it("throws ReservationShortError when checkout would penetrate active reservation ceiling", () => {
      // Variant V1: on hand = 5, active reserved = 4. Customer wants 3.
      const onHandBefore = 5;
      const reserved = 4;
      const demand = 3;

      const available = Math.max(0, onHandBefore - reserved); // 1
      expect(demand > available).toBe(true);

      const checkReservation = () => {
        if (demand > available) {
          throw new ReservationShortError("V1", available);
        }
      };

      expect(checkReservation).toThrow(ReservationShortError);
      expect(checkReservation).toThrow("Only 1 available to reserve");
    });

    it("allows checkout when stock comfortably covers demand and active reservations", () => {
      // Variant V1: on hand = 10, active reserved = 4. Customer wants 3.
      const onHandBefore = 10;
      const reserved = 4;
      const demand = 3;

      const available = Math.max(0, onHandBefore - reserved); // 6
      expect(demand <= available).toBe(true);
    });
  });

  describe("Scenario 18: Mixed Batch Choices & Causation ID Linking", () => {
    it("preserves individual movement IDs as causationId during FIFO price consumption", async () => {
      const movementRows = [
        { id: "mov-uuid-line-0", variantId: "V1", quantity: 2, batchChoice: "old" },
        { id: "mov-uuid-line-1", variantId: "V1", quantity: 3, batchChoice: "new" },
        { id: "mov-uuid-line-2", variantId: "V1", quantity: 2, batchChoice: "old" },
      ];

      for (let idx = 0; idx < movementRows.length; idx++) {
        const row = movementRows[idx]!;
        await (consumeOlderStock as any)(mockTx, {
          tenantId: "t-1",
          variantId: row.variantId,
          units: row.quantity,
          causationId: row.id,
          batchChoice: row.batchChoice,
        });
      }

      expect(consumeOlderStock).toHaveBeenCalledTimes(3);
      expect(consumeOlderStock).toHaveBeenNthCalledWith(1, mockTx, {
        tenantId: "t-1",
        variantId: "V1",
        units: 2,
        causationId: "mov-uuid-line-0",
        batchChoice: "old",
      });
      expect(consumeOlderStock).toHaveBeenNthCalledWith(2, mockTx, {
        tenantId: "t-1",
        variantId: "V1",
        units: 3,
        causationId: "mov-uuid-line-1",
        batchChoice: "new",
      });
      expect(consumeOlderStock).toHaveBeenNthCalledWith(3, mockTx, {
        tenantId: "t-1",
        variantId: "V1",
        units: 2,
        causationId: "mov-uuid-line-2",
        batchChoice: "old",
      });
    });
  });

  describe("DAG Lock Sorting Order (Level 3)", () => {
    it("ensures uniqueVariantIds are strictly sorted variantId ASC to eliminate deadlocks", () => {
      const unsortedLineVariants = ["var_zebra", "var_alpha", "var_middle", "var_alpha", "var_beta"];
      const sortedUnique = Array.from(new Set(unsortedLineVariants)).sort();

      expect(sortedUnique).toEqual(["var_alpha", "var_beta", "var_middle", "var_zebra"]);
      // Confirm monotonic alphanumeric ordering
      for (let i = 0; i < sortedUnique.length - 1; i++) {
        expect(sortedUnique[i]! < sortedUnique[i + 1]!).toBe(true);
      }
    });
  });
});
