import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQueryRaw = vi.fn();
vi.mock("@/server/db", () => ({
  db: {
    $queryRaw: (...args: unknown[]) => mockQueryRaw(...args),
  },
}));

import { GET } from "@/app/api/v1/health/route";

describe("GET /api/v1/health Liveness and Readiness Probe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 200 OK and connected status when database is reachable", async () => {
    mockQueryRaw.mockResolvedValueOnce([{ "?column?": 1 }]);

    const res = await GET();
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.database).toBe("connected");
    expect(typeof body.uptimeSeconds).toBe("number");
    expect(typeof body.timestamp).toBe("string");
  });

  it("returns 503 Service Unavailable when database connection fails", async () => {
    mockQueryRaw.mockRejectedValueOnce(new Error("Connection refused: 5432"));

    const res = await GET();
    expect(res.status).toBe(503);

    const body = await res.json();
    expect(body.status).toBe("error");
    expect(body.database).toBe("disconnected");
    expect(body.error).toContain("Connection refused");
  });
});
