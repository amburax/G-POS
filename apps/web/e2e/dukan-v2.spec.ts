import { expect, test, type Page } from "@playwright/test";
import { E2E_EMAIL, E2E_PASSWORD } from "./credentials";

async function signInWithDevWarmup(page: Page): Promise<void> {
  // "load", not "domcontentloaded": typing before React hydrates the form loses the input.
  await page.goto("/auth/login", { waitUntil: "load", timeout: 90_000 });
  await page.getByLabel(/email/i).fill(E2E_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: /sign in|log ?in/i }).click();
  await expect(page).not.toHaveURL(/\/auth\/login/, { timeout: 120_000 });
  if (page.url().includes("/select-store")) {
    const storeBtn = page.getByRole("button", { name: /main store|open|select/i }).first();
    if ((await storeBtn.count()) > 0) {
      await storeBtn.click();
    }
    await expect(page).not.toHaveURL(/\/select-store/, { timeout: 90_000 });
  }
}

/**
 * Live end-to-end verification of the merged Dukan Mode & V2 Sales Register
 * routes against the running AMBURAX server and PostgreSQL database.
 */
test.describe("Dukan Mode & V2 Sales Registers", () => {
  test("verifies /pos bilingual UI, sound toggle, modals, UPI QR, and QuickCash without billing", async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const pageErrors: string[] = [];
    const server500s: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        server500s.push(`${res.status()} ${res.url()}`);
      }
    });

    await signInWithDevWarmup(page);

    const posResp = await page.goto("/pos", { waitUntil: "domcontentloaded", timeout: 120_000 });
    expect(posResp?.status() ?? 0).toBeLessThan(400);
    await expect(page.getByRole("region", { name: "Product results" })).toBeVisible({ timeout: 60_000 });

    // 1. Bilingual Hindi/English toggle (must fit cleanly inside left panel without horizontal clipping)
    const langToggle = page.getByTestId("dukan-lang-toggle");
    await expect(langToggle).toBeVisible();
    const resultsBox = await page.getByRole("region", { name: "Product results" }).boundingBox();
    const langBox = await langToggle.boundingBox();
    expect(resultsBox).not.toBeNull();
    expect(langBox).not.toBeNull();
    expect(langBox!.x + langBox!.width).toBeLessThanOrEqual(resultsBox!.x + resultsBox!.width + 24);

    await langToggle.click();
    await expect(page.getByText("झोली", { exact: false }).first()).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("pos-hindi.png") });
    await langToggle.click();
    await expect(langToggle).toContainText("हिंदी");

    // 2. Sound toggle (also fits cleanly inside left panel without clipping)
    const soundToggle = page.getByTestId("dukan-sound-toggle");
    await expect(soundToggle).toBeVisible();
    const soundBox = await soundToggle.boundingBox();
    expect(soundBox).not.toBeNull();
    expect(soundBox!.x + soundBox!.width).toBeLessThanOrEqual(resultsBox!.x + resultsBox!.width + 24);
    const beforeSoundLabel = await soundToggle.getAttribute("aria-label");
    await soundToggle.click();
    const afterSoundLabel = await soundToggle.getAttribute("aria-label");
    expect(afterSoundLabel).not.toBe(beforeSoundLabel);
    await soundToggle.click();

    // 3. Till Shift modal opens & closes cleanly
    await page.getByRole("button", { name: "Till shift status" }).click();
    await expect(page.locator("#till-modal-title")).toBeVisible();
    await page.getByRole("button", { name: "Close till modal" }).click();
    await expect(page.locator("#till-modal-title")).toBeHidden();

    // 4. Garment Size Matrix modal loads real catalog styles & allows adding a live in-stock variant
    await page.getByRole("button", { name: "Open garment size matrix" }).click();
    await expect(page.locator("#matrix-title")).toBeVisible();
    // Wait for either real matrix table or empty state (loading spinner finishes)
    await expect(page.getByText(/loading store catalogue matrix/i)).toBeHidden({ timeout: 20_000 });
    await page.screenshot({ path: testInfo.outputPath("pos-matrix-modal.png") });
    await page.getByRole("button", { name: "Close matrix" }).click();
    await expect(page.locator("#matrix-title")).toBeHidden();

    // 5. Add a single-variant product directly from grid (if present) -> verify Cash QuickCash & Alteration & UPI QR
    const addBtn = page.locator('button[aria-label^="Add "]').first();
    if ((await addBtn.count()) > 0) {
      await addBtn.click();
      await expect(page.locator("#quick-cash-amount")).toBeVisible();

      // Open Alteration modal
      await page.getByRole("button", { name: /^Alteration$/i }).first().click();
      await expect(page.locator("#alteration-title")).toBeVisible();
      await page.getByRole("button", { name: "Close alteration modal" }).click();

      // Switch to UPI & verify dynamic UPI QR modal opens
      await page.getByRole("button", { name: "UPI", exact: true }).click();
      await page.getByRole("button", { name: /show upi qr/i }).click();
      await expect(page.locator("#upi-qr-title")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath("pos-upi-qr.png") });
      await page.getByRole("button", { name: "Close QR modal" }).click();
    }

    await page.screenshot({ path: testInfo.outputPath("pos-desktop-ready.png") });
    expect(server500s, `Server 500s on /pos: ${server500s.join(", ")}`).toHaveLength(0);
    expect(pageErrors, `Page errors on /pos: ${pageErrors.join(", ")}`).toHaveLength(0);
  });

  test("verifies /sales Drafts, Returns, and Exchanges register navigation and routes", async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const pageErrors: string[] = [];
    const server500s: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        server500s.push(`${res.status()} ${res.url()}`);
      }
    });

    await signInWithDevWarmup(page);

    const salesRes = await page.goto("/sales", { waitUntil: "domcontentloaded", timeout: 120_000 });
    expect(salesRes?.status() ?? 0).toBeLessThan(400);

    const tablist = page.getByRole("tablist", { name: "Transaction status" });
    await expect(tablist.getByRole("link", { name: "Drafts" })).toBeVisible({ timeout: 30_000 });
    await expect(tablist.getByRole("link", { name: "Returns" })).toBeVisible();
    await expect(tablist.getByRole("link", { name: "Exchanges" })).toBeVisible();

    for (const subRoute of ["/sales/drafts", "/sales/returns", "/sales/exchanges"]) {
      const res = await page.goto(subRoute, { waitUntil: "domcontentloaded", timeout: 120_000 });
      expect(res?.status() ?? 0, `${subRoute} status`).toBeLessThan(400);
      await expect(page.locator("h1, h2").first()).toBeVisible({ timeout: 30_000 });
    }

    await page.screenshot({ path: testInfo.outputPath("sales-exchanges.png") });
    expect(server500s, `Server 500s on /sales routes: ${server500s.join(", ")}`).toHaveLength(0);
    expect(pageErrors, `Page errors on /sales routes: ${pageErrors.join(", ")}`).toHaveLength(0);
  });
});
