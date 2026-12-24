import { test, expect } from "@playwright/test";
import { signIn } from "./auth";

/**
 * Which routes actually render for a signed-in user.
 *
 * "It compiles" and "it renders" are different claims, and only the second one is worth
 * anything to a merchant. This records the second, for every route in the application shell,
 * so the inventory in the report is measured rather than asserted.
 */

// The shell's pages under src/app/(app). There is no /home: "/" redirects to /dashboard (HO-03).
const ROUTES = [
  "/dashboard",
  "/till",
  "/pos",
  "/sales",
  "/products",
  "/customers",
  "/inventory",
  "/khata",
  "/suppliers",
  "/offers",
  "/reports",
  "/commerce",
  "/b2b",
  "/ai",
  "/settings",
  "/cash",
  "/operations",
  "/purchases",
  "/staff",
  "/stores",
];

// A cold `next dev` compiles each route on first visit, which can take most of a minute on
// Windows. Budget per route, so a cold server is slow rather than a failure (HO-03).
const PER_ROUTE_MS = 60_000;

test("every shell route renders without a server error", async ({ page }) => {
  test.setTimeout(ROUTES.length * PER_ROUTE_MS);
  await signIn(page);

  const results: string[] = [];
  for (const route of ROUTES) {
    const response = await page.goto(route, { waitUntil: "domcontentloaded", timeout: PER_ROUTE_MS });
    const status = response?.status() ?? 0;
    const landed = new URL(page.url()).pathname;
    const heading = (await page.locator("h1, h2").first().textContent().catch(() => null))?.trim();
    results.push(`${route} -> HTTP ${status} at ${landed} :: ${heading ?? "(no heading)"}`);
    expect(status, `${route} must not be a server error`).toBeLessThan(500);
    expect(status, `${route} must exist`).not.toBe(404);
  }
  console.log("ROUTE RENDER RESULTS:\n" + results.join("\n"));
});
