import { describe, expect, it, vi, beforeEach } from "vitest";

const mockDb = {
  $queryRaw: vi.fn(),
  $disconnect: vi.fn(async () => {}),
  outboxEvent: { updateMany: vi.fn() },
};

vi.mock("@/server/db", () => ({ db: mockDb }));

const { runOutboxWorker } = await import("@/server/events/outboxRunner");
const { parseTenantAllowList, EXIT_OK, EXIT_FAILED, EXIT_NO_TRANSPORT } = await import(
  "@/server/events/outboxWorker"
);

describe("Workstream C: Standalone Outbox Worker & Runner Lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.$queryRaw.mockResolvedValue([]);
    mockDb.outboxEvent.updateMany.mockResolvedValue({ count: 0 });
  });

  describe("tenant allow-list parsing", () => {
    it("returns undefined for unset or empty env string", () => {
      expect(parseTenantAllowList({})).toBeUndefined();
      expect(parseTenantAllowList({ OUTBOX_TENANT_IDS: "" })).toBeUndefined();
      expect(parseTenantAllowList({ OUTBOX_TENANT_IDS: "   " })).toBeUndefined();
    });

    it("parses and deduplicates comma-separated tenant IDs", () => {
      const parsed = parseTenantAllowList({
        OUTBOX_TENANT_IDS: " tenant-1, tenant-2,tenant-1 , tenant-3 ",
      });
      expect(parsed).toEqual(["tenant-1", "tenant-2", "tenant-3"]);
    });
  });

  describe("exit codes contract", () => {
    it("exports standard exit codes for process supervisor", () => {
      expect(EXIT_OK).toBe(0);
      expect(EXIT_FAILED).toBe(1);
      expect(EXIT_NO_TRANSPORT).toBe(78);
    });
  });

  describe("backlog drainage behavior", () => {
    it("yields immediately without sleeping when full batch is claimed", async () => {
      const batchSize = 10;
      const fakeRows = Array.from({ length: 10 }, (_, i) => ({
        id: `evt-${i}`,
        tenantId: "tenant-a",
        storeId: "store-a",
        eventType: "SaleCompleted",
        eventVersion: 1,
        occurredAt: new Date(),
        actorUserId: "user-a",
        correlationId: "corr-1",
        causationId: null,
        entityId: "sale-1",
        payload: { n: i },
        attempts: 1,
      }));

      // Cycle 1: full batch (10 items). Cycle 2: empty (0 items).
      mockDb.$queryRaw.mockResolvedValueOnce(fakeRows).mockResolvedValueOnce([]);
      mockDb.outboxEvent.updateMany.mockResolvedValue({ count: 1 });

      const sleeps: number[] = [];
      const publisher = { publish: vi.fn(async () => {}) };

      const summary = await runOutboxWorker({
        publisher,
        batchSize,
        maxCycles: 2,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      });

      expect(summary.cycles).toBe(2);
      expect(summary.claimed).toBe(10);
      expect(summary.published).toBe(10);

      // Cycle 1 had claimed >= batchLimit (10 >= 10), so it yielded immediately (waitMs = 0)
      expect(sleeps[0]).toBe(0);
    });

    it("sleeps for default idle interval when queue is empty", async () => {
      mockDb.$queryRaw.mockResolvedValue([]);
      const sleeps: number[] = [];
      const publisher = { publish: vi.fn(async () => {}) };

      await runOutboxWorker({
        publisher,
        batchSize: 20,
        maxCycles: 2,
        intervalMs: 5000,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      });

      // Cycle 1 claimed 0 (< 20), so it slept for intervalMs (5000)
      expect(sleeps[0]).toBe(5000);
    });
  });
});
