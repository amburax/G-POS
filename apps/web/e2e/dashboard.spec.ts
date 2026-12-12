import { test, expect } from "@playwright/test";
import { signIn } from "./auth";

test.describe("Dashboard F3.1", () => {
  test("User can log in, view KPIs, and log out", async ({ page }) => {
    // 1. Log in
    await signIn(page);
    
    // Check url is home
    await expect(page).toHaveURL(/.*\/(dashboard|home)/);

    // 2. View KPIs
    await expect(page.getByText("TODAY'S SALES")).toBeVisible();
    await expect(page.locator("h2", { hasText: "Hourly sales" })).toBeVisible();
    await expect(page.locator("h2", { hasText: "Fast-moving products" })).toBeVisible();
    await expect(page.locator("h2", { hasText: "Recent sales" })).toBeVisible();
    await expect(page.locator("h2", { hasText: "Store staff" })).toBeVisible();

    // 3. Log out via user menu
    const accountTrigger = page.getByRole("button", { name: /Account menu/i });
    await accountTrigger.click();

    const logoutButton = page.locator("div[role='menuitem']", { hasText: "Sign out" });
    await expect(logoutButton).toBeVisible();
    await logoutButton.click();

    // Should be redirected to login
    await expect(page).toHaveURL(/.*\/auth\/login/);
    await expect(page.locator("button", { hasText: "Sign in" })).toBeVisible();
  });
});
