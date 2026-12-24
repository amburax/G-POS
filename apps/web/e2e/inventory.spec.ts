import { test, expect } from "@playwright/test";

test.describe("Inventory Management F5", () => {
  test("Owner can view inventory, perform a receipt, and see the movement", async ({ page }) => {
    // 1. Login
    await page.goto("/auth/login");
    await page.fill('input[name="email"]', "owner@demo.amburax.test");
    await page.fill('input[name="password"]', process.env.E2E_PASSWORD || "Passw0rd!123");
    await page.click('button[type="submit"]');

    // Wait for Dashboard
    await expect(page).toHaveURL(/.*\/(dashboard|home|select-store)/);

    // 2. Navigate to Inventory
    await page.click("text=Inventory");
    await expect(page).toHaveURL(/.*\/inventory/);

    // Verify overview is visible
    await expect(page.getByText("TOTAL TRACKED")).toBeVisible();
    await expect(page.locator("h1", { hasText: "Inventory" })).toBeVisible();

    // 3. Receive stock
    await page.click("text=Receive Stock");
    await expect(page).toHaveURL(/.*\/inventory\/receipts\/new/);

    // Fill the receipt form
    const picker = page.locator('#variantId');
    await picker.waitFor();
    await picker.fill("T-Shirt");
    const option = page.locator('#variantId-list li').first();
    await option.waitFor({ timeout: 10_000 });
    await option.click();
    await page.fill('input[name="quantity"]', "10");
    await page.fill('input[name="reason"]', "E2E Test Receipt");

    await page.click('button[type="submit"]');

    // Wait for the form's own redirect to land. `/.*\/inventory/` also matched the receipt page
    // itself, so the test clicked Movements while the save was still in flight and the form's
    // later router.push("/inventory?...") took the page back (E2E-INV-01: a test race, not an
    // app bug).
    await expect(page).toHaveURL(/\/inventory\?success=receipt_created/);

    // 4. View movement history
    await page.getByRole("link", { name: "Movements", exact: true }).click();
    await expect(page).toHaveURL(/.*\/inventory\/movements/);

    // Verify the receipt movement is in the list
    await expect(page.locator("td", { hasText: "RECEIPT" }).first()).toBeVisible();
    await expect(page.locator("span", { hasText: "+10" }).first()).toBeVisible();
  });
});
