import { describe, it, expect } from "vitest";
// @ts-expect-error - next.config.mjs has no ambient declaration file
import nextConfig from "../../next.config.mjs";

describe("HTTP Security Headers Configuration", () => {
  it("disables x-powered-by header", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("configures strict security headers for all routes", async () => {
    expect(typeof nextConfig.headers).toBe("function");
    const headersList = await nextConfig.headers();
    expect(Array.isArray(headersList)).toBe(true);

    const rootConfig = headersList.find((h: any) => h.source === "/:path*");
    expect(rootConfig).toBeDefined();

    const headerMap = new Map<string, string>();
    for (const h of rootConfig.headers) {
      headerMap.set(h.key.toLowerCase(), h.value);
    }

    expect(headerMap.get("x-content-type-options")).toBe("nosniff");
    expect(headerMap.get("x-frame-options")).toBe("DENY");
    expect(headerMap.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(headerMap.get("strict-transport-security")).toContain("max-age=");
    expect(headerMap.get("content-security-policy")).toContain("default-src 'self'");
    expect(headerMap.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(headerMap.get("permissions-policy")).toBeDefined();
    expect(headerMap.get("permissions-policy")).toContain("camera=(self)");
  });

  it("restricts allowedDevOrigins in production", () => {
    // If NODE_ENV is production, allowedDevOrigins should be empty or disabled
    if (process.env.NODE_ENV === "production") {
      expect(nextConfig.allowedDevOrigins).toBeUndefined();
    }
  });
});
