import { test, expect } from "@playwright/test";
import { signIn } from "./auth";
import { db, demoTenant, aSellableVariant } from "./db";
import { ensureTerminal, openShift } from "./terminal";

/**
 * OFF-02 / OFF-03 in a real browser: the network drops mid-shift, a cash bill is taken anyway,
 * and it reaches the server when the network returns.
 *
 * `context.setOffline(true)` is the real thing as far as the page can tell: `navigator.onLine`
 * turns false, the `offline` event fires and every fetch fails. The bill goes into IndexedDB with
 * an offline slip and no bill number; `setOffline(false)` fires `online`, the queue replays under
 * the same idempotency key, and the database then holds exactly one sale for that key, numbered
 * by the server.
 */

test.afterAll(async () => {
  await db.$disconnect();
});

test("a cash bill taken offline is queued with a slip and synced on reconnect", async ({ page, context }) => {
  test.slow();
  await signIn(page);
  const terminal = await ensureTerminal(page);
  await openShift(page, terminal);

  const { tenant } = await demoTenant();
  const variant = await aSellableVariant(tenant.id);

  // Scan while online, as a cashier would before the line drops.
  const scan = page.getByLabel(/scan or type a barcode/i);
  await scan.fill(variant.barcode!);
  await scan.press("Enter");
  await expect(page.getByLabel(new RegExp(`^quantity of ${variant.product.name}$`, "i"))).toBeVisible();

  await context.setOffline(true);
  await expect(page.getByText(/offline\. bills are kept on this till/i)).toBeVisible();

  // Card is refused offline; cash is allowed.
  await page.getByRole("button", { name: /^card$/i }).click();
  await expect(page.getByText(/card payments need the internet/i)).toBeVisible();
  await page.getByRole("button", { name: /^cash$/i }).click();

  await page.getByRole("button", { name: /^take /i }).click();

  const slip = page.getByTestId("offline-slip");
  await expect(slip).toBeVisible();
  await expect(slip).toContainText("Offline slip - not a tax invoice. The bill number is given when the till reconnects.");
  await expect(slip).not.toContainText(/bill\s+[A-Z]+-\d+/);
  await expect(page.getByRole("button", { name: /offline bills: 1 queued/i })).toBeVisible();

  // The key of the queued bill, read from IndexedDB, so the server row can be matched to it.
  const key = await page.evaluate(
    () =>
      new Promise<string | null>((resolve) => {
        const open = indexedDB.open("amburax_pos_offline_v1");
        open.onsuccess = () => {
          const req = open.result.transaction("queue", "readonly").objectStore("queue").getAll();
          req.onsuccess = () => {
            const pending = (req.result as { idempotencyKey: string; status: string; createdAt: number }[])
              .filter((b) => b.status === "pending")
              .sort((a, b) => b.createdAt - a.createdAt);
            resolve(pending[0]?.idempotencyKey ?? null);
          };
          req.onerror = () => resolve(null);
        };
        open.onerror = () => resolve(null);
      }),
  );
  expect(key).toBeTruthy();
  expect(await db.sale.count({ where: { tenantId: tenant.id, idempotencyKey: key! } })).toBe(0);

  await page.keyboard.press("F9");
  await context.setOffline(false);

  // Replayed on the online event: one sale, under the same key, with a server bill number.
  await expect
    .poll(() => db.sale.count({ where: { tenantId: tenant.id, idempotencyKey: key! } }), { timeout: 20_000 })
    .toBe(1);
  const sale = await db.sale.findFirstOrThrow({
    where: { tenantId: tenant.id, idempotencyKey: key! },
    select: { id: true, billNumber: true },
  });

  await expect(page.getByRole("button", { name: /offline bills: 0 queued/i })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: /offline bills: 0 queued/i }).click();
  const dialog = page.getByRole("dialog", { name: /offline bills/i });
  const reprint = dialog.getByRole("link", { name: new RegExp(`reprint bill ${sale.billNumber}`, "i") });
  await expect(reprint).toHaveAttribute("href", `/sales/${sale.id}`);
});
