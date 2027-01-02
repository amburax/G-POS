import { test, expect } from "@playwright/test";
import { E2E_EMAIL, E2E_PASSWORD } from "./credentials";

test.describe("F6.1 Customer Directory", () => {
  test.beforeEach(async ({ page }) => {
    // Basic login setup for e2e tests
    await page.goto("/auth/login");
    await page.fill('input[name="email"]', E2E_EMAIL);
    await page.fill('input[name="password"]', E2E_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/dashboard|\/home/);
  });

  test("loads the customer due & khata page and displays khata metrics", async ({ page }) => {
    await page.goto("/khata");
    await expect(page.locator("text=Customer Due & Khata")).toBeVisible();
    await expect(page.locator("text=Total Due Amount")).toBeVisible();
    await expect(page.locator("text=Overdue Customers")).toBeVisible();
    await expect(page.locator("text=Active Khata")).toBeVisible();
  });

  test("can search customers", async ({ page }) => {
    await page.goto("/customers");
    await page.getByPlaceholder(/Search name, phone or email/i).fill("UnknownCustomerXYZ");
    await page.getByPlaceholder(/Search name, phone or email/i).press("Enter");
    await expect(page.getByText(/No customers match “UnknownCustomerXYZ”/i)).toBeVisible();
  });

  test("can open customer detail panel", async ({ page }) => {
    await page.goto("/customers");
    // Wait for the table to load
    await expect(page.locator("table")).toBeVisible();
    
    // Click 'View' on the first customer
    await page.locator("table").getByRole("link", { name: "View" }).first().click();
    
    // Check panel
    await expect(page.getByText("Customer Details")).toBeVisible();
  });
});
