import { test, expect } from "@playwright/test";
import { signIn } from "./auth";

/**
 * Creating a product through the five-step Add Product wizard, then adding a second variant.
 *
 * E2E-CAT-01: this spec used to drive the single-page form the wizard replaced. It now walks the
 * wizard as an owner would: basics, tax, sizes and colours (none picked, so one Free Size /
 * Standard row), the price grid, review and save. Nothing is stubbed.
 */
test.describe("Catalog Management F4", () => {
  test("Owner can create a product with the wizard, then add a variant", async ({ page }) => {
    test.setTimeout(180_000);
    await signIn(page);
    await expect(page).toHaveURL(/\/(dashboard|select-store)/);

    // 1. From the catalogue to the wizard.
    await page.goto("/products");
    await page.getByRole("link", { name: "Add product", exact: true }).click();
    await expect(page).toHaveURL(/\/products\/new/);

    // 2. Step 1, basics.
    const productName = `E2E Product ${Date.now()}`;
    await page.locator("#wiz-name").fill(productName);
    await page.locator("#wiz-category").fill("E2E Testing");
    await page.getByRole("button", { name: /Next: Tax & GST/ }).click();

    // 3. Step 2, tax: the defaults are fine for this journey.
    await page.getByRole("button", { name: /Next: Size & Colours/ }).click();

    // 4. Step 3: the wizard preselects the first size group and three colours; keep them.
    await page.getByRole("button", { name: /Generate Variant Grid/ }).click();

    // 5. Step 4, the price grid: one retail price for every row through bulk fill.
    await page.locator("#wiz-bulk-retail").fill("499");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await page.getByRole("button", { name: /Next: Wholesale & Review/ }).click();

    // 6. Step 5, save. The label-printing dialog follows; closing it opens the product.
    await page.getByRole("button", { name: /Save Product & Generate Barcodes/ }).click();
    const labels = page.getByRole("dialog");
    await expect(labels).toBeVisible();
    await labels.getByRole("button", { name: "Close", exact: true }).first().click();

    await expect(page).toHaveURL(/\/products\/[a-z0-9-]+$/);
    await expect(page.locator("h1", { hasText: productName })).toBeVisible();
    // The variant table sits behind the "Variants Matrix" tab of the product page.
    await page.getByRole("button", { name: /Variants Matrix/ }).click();
    await expect(page.locator("td", { hasText: /^SKU-E2EP-/ }).first()).toBeVisible();
    const productUrl = new URL(page.url()).pathname;

    // 7. A second variant through the variant form.
    await page.goto(`${productUrl}/variants/new`);
    const sku = `SKU-E2E-${Date.now()}`;
    await page.fill("input[name='sku']", sku);
    await page.fill("input[name='priceMinor']", "99.99");
    await page.fill("input[name='size']", "XL");
    await page.fill("input[name='colour']", "Blue");
    await page.getByRole("button", { name: "Save Variant" }).click();

    await expect(page).toHaveURL(new RegExp(`${productUrl}$`));
    await page.getByRole("button", { name: /Variants Matrix/ }).click();
    const row = page.locator("tr", { has: page.locator("td", { hasText: sku }) });
    await expect(row).toBeVisible();
    await expect(row).toContainText("99.99");
  });
});
