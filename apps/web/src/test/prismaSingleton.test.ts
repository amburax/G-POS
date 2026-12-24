import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * RISK-PERF-03: the Prisma client is cached on globalThis in every environment, so a second
 * evaluation of `@/server/db` in production reuses the first client and its connection pool
 * instead of opening another one.
 */
describe("the Prisma client singleton", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    globalThis.__prisma = undefined;
  });

  for (const env of ["production", "development"]) {
    it(`is reused across module loads under NODE_ENV=${env}`, async () => {
      vi.stubEnv("NODE_ENV", env);
      globalThis.__prisma = undefined;

      vi.resetModules();
      const first = (await import("@/server/db")).db;
      expect(globalThis.__prisma).toBe(first);

      vi.resetModules();
      const second = (await import("@/server/db")).db;
      expect(second).toBe(first);
    });
  }
});
