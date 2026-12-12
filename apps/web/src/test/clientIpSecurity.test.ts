import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { clientIp } from "@/lib/request";

describe("clientIp() Trusted Ingress IP Extraction & Anti-Spoofing", () => {
  it("prioritizes x-real-ip header over x-forwarded-for", () => {
    const req = new NextRequest("http://localhost:3000/api/test", {
      headers: {
        "x-real-ip": "203.0.113.195",
        "x-forwarded-for": "198.51.100.1, 10.0.0.1",
      },
    });
    expect(clientIp(req)).toBe("203.0.113.195");
  });

  it("prioritizes cf-connecting-ip header over x-forwarded-for", () => {
    const req = new NextRequest("http://localhost:3000/api/test", {
      headers: {
        "cf-connecting-ip": "198.51.100.44",
        "x-forwarded-for": "192.168.1.1, 10.0.0.2",
      },
    });
    expect(clientIp(req)).toBe("198.51.100.44");
  });

  it("extracts rightmost trusted proxy hop when multiple x-forwarded-for IPs exist to prevent spoofing", () => {
    const req = new NextRequest("http://localhost:3000/api/test", {
      headers: {
        // Attacker injects "1.2.3.4", upstream proxy appends "198.51.100.99"
        "x-forwarded-for": "1.2.3.4, 198.51.100.99",
      },
    });
    expect(clientIp(req)).toBe("198.51.100.99");
  });

  it("returns single IP from x-forwarded-for correctly", () => {
    const req = new NextRequest("http://localhost:3000/api/test", {
      headers: {
        "x-forwarded-for": "203.0.113.5",
      },
    });
    expect(clientIp(req)).toBe("203.0.113.5");
  });

  it("returns unknown when no IP headers are present", () => {
    const req = new NextRequest("http://localhost:3000/api/test");
    expect(clientIp(req)).toBe("unknown");
  });
});
