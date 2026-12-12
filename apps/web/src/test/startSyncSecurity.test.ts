import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Mock env
vi.mock("@/lib/env", () => ({
  env: {
    SESSION_COOKIE_NAME: "amburax_session",
    INTERNAL_SERVICE_KEY: "super-secure-secret-service-token-2026",
  },
}));

// Mock posContext
const mockResolvePosContext = vi.fn();
vi.mock("@/server/sales/posContext", () => ({
  resolvePosContext: (...args: unknown[]) => mockResolvePosContext(...args),
}));

// Mock operations
const mockStartBackgroundSync = vi.fn();
vi.mock("@/server/ops/operations", () => ({
  startBackgroundSync: (...args: unknown[]) => mockStartBackgroundSync(...args),
}));

// Mock cookies
const mockGetCookie = vi.fn();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: mockGetCookie,
  }),
}));

import { POST } from "@/app/api/v1/operations/start-sync/route";

describe("POST /api/v1/operations/start-sync Security Verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCookie.mockReturnValue(undefined);
    mockResolvePosContext.mockResolvedValue({ status: "invalid_token" });
    mockStartBackgroundSync.mockReturnValue({ queued: true });
  });

  it("rejects unauthenticated requests with 401 Unauthorized", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/operations/start-sync", {
      method: "POST",
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe("unauthorized");
    expect(mockStartBackgroundSync).not.toHaveBeenCalled();
  });

  it("REJECTS legacy x-internal-sync: local-admin backdoor with 401 Unauthorized", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/operations/start-sync", {
      method: "POST",
      headers: {
        "x-internal-sync": "local-admin",
      },
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error.code).toBe("unauthorized");
    expect(mockStartBackgroundSync).not.toHaveBeenCalled();
  });

  it("rejects requests with forged or invalid Bearer tokens", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/operations/start-sync", {
      method: "POST",
      headers: {
        authorization: "Bearer wrong-attacker-token",
        "x-amburax-tenant-id": "t-1234",
      },
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockStartBackgroundSync).not.toHaveBeenCalled();
  });

  it("rejects service requests with valid Bearer token but missing x-amburax-tenant-id", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/operations/start-sync", {
      method: "POST",
      headers: {
        authorization: "Bearer super-secure-secret-service-token-2026",
      },
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockStartBackgroundSync).not.toHaveBeenCalled();
  });

  it("allows machine-to-machine service sync with valid Bearer token and tenant header", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/operations/start-sync", {
      method: "POST",
      headers: {
        authorization: "Bearer super-secure-secret-service-token-2026",
        "x-amburax-tenant-id": "tenant-corp-enterprise-99",
      },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(mockStartBackgroundSync).toHaveBeenCalledWith({
      actor: {
        tenantId: "tenant-corp-enterprise-99",
        userId: "sys:sync-service",
        tenantRole: "OWNER",
        membershipRole: "STORE_MANAGER",
      },
    });
  });

  it("allows interactive user sync with valid session cookie", async () => {
    mockGetCookie.mockReturnValue({ value: "valid-session-token" });
    mockResolvePosContext.mockResolvedValue({
      status: "ok",
      context: {
        tenantId: "tenant-session-123",
        userId: "user-cashier-456",
        tenantRole: "STAFF",
        membershipRole: "CASHIER",
      },
    });

    const req = new NextRequest("http://localhost:3000/api/v1/operations/start-sync", {
      method: "POST",
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(mockStartBackgroundSync).toHaveBeenCalledWith({
      actor: {
        tenantId: "tenant-session-123",
        userId: "user-cashier-456",
        tenantRole: "STAFF",
        membershipRole: "CASHIER",
      },
    });
  });
});
