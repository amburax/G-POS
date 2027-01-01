import { describe, expect, it, vi, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";
import { render, screen, waitFor, within } from "./render";
import { PosTerminal } from "@/app/(app)/pos/PosTerminal";
import { LineDiscountModal } from "@/app/(app)/pos/LineDiscountModal";
import { RetrieveBillModal } from "@/app/(app)/pos/RetrieveBillModal";
import { CartMobileDrawer } from "@/client/pos/CartMobileDrawer";
import { stubApi, SHIRT, SALE } from "./apiStub";

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
});

describe("POS Group 2 fixes — component checks", () => {
  it("hides CartMobileDrawer sticky bar and dialog on print media", () => {
    render(
      <CartMobileDrawer itemCount={2} totalMinor={250000} isOpen={true} onOpenChange={() => {}}>
        <div>Child</div>
      </CartMobileDrawer>,
    );

    const payBtn = screen.getByRole("button", { name: /review cart & pay/i });
    expect(payBtn.closest("div")?.className).toContain("print:hidden");

    const dialog = screen.getByRole("dialog", { name: /cart & checkout/i });
    expect(dialog.className).toContain("print:hidden");
  });

  it("RetrieveBillModal renders rupee total instead of ₹NaN.NaN", async () => {
    stubApi([
      {
        path: "/api/v1/sales/held-bills",
        replies: [
          {
            kind: "ok",
            body: {
              heldBills: [
                {
                  id: "hb-1",
                  customerName: "Walk-in",
                  heldByUser: { id: "u1", name: "Owner" },
                  items: [
                    {
                      id: "hbi-1",
                      quantity: 2,
                      variant: { id: "v1", sku: "SHIRT-M", priceMinor: 129900 },
                    },
                  ],
                  createdAt: "2027-01-01T10:00:00.000Z",
                  version: 1,
                },
              ],
            },
          },
        ],
      },
    ]);

    render(
      <RetrieveBillModal
        open={true}
        onClose={() => {}}
        onRetrieve={() => {}}
      />,
    );

    const row = await screen.findByText(/₹2,598\.00/);
    expect(row).toBeTruthy();
    expect(document.body.textContent).not.toContain("NaN");
  });

  it("LineDiscountModal offers quick reason pills and closes on Escape inside reason input", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onApply = vi.fn();

    render(
      <LineDiscountModal
        isOpen={true}
        onClose={onClose}
        line={{
          variantId: "v1",
          productName: "Cotton Shirt",
          sku: "SHIRT-M",
          quantity: 1,
          unitPriceMinor: 129900,
        }}
        mayGiveLargeDiscount={true}
        onApply={onApply}
        onReset={() => {}}
      />,
    );

    await user.click(screen.getByRole("button", { name: "10%" }));
    await user.click(screen.getByRole("button", { name: "Minor flaw" }));
    await user.click(screen.getByRole("button", { name: /^apply discount$/i }));

    expect(onApply).toHaveBeenCalledWith(116910, "Minor flaw");

    const reasonInput = screen.getByLabelText(/reason for line discount/i);
    await user.click(reasonInput);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });

  it("submits catalog unitPriceMinor and total discount on line-discounted sale, and exposes working Return/Exchange links", async () => {
    const user = userEvent.setup();
    const scannedShirt = {
      ...SHIRT,
      priceMinor: 129900,
      taxTreatment: "TAXABLE",
      imageUrl: null,
    };
    const stub = stubApi([
      { path: "/api/v1/catalog/search", replies: [{ kind: "ok", body: { results: [] } }] },
      { path: "/api/v1/catalog/facets", replies: [{ kind: "ok", body: { categories: [], brands: [], sizes: [], colours: [] } }] },
      { path: "/api/v1/pos/scan", replies: [{ kind: "ok", body: { item: scannedShirt } }] },
      {
        path: "/api/v1/sales/sale-1",
        replies: [
          {
            kind: "ok",
            body: {
              sale: {
                ...SALE,
                totalMinor: 116910,
                discountMinor: 12990,
                paidMinor: 116910,
                storeName: "Main Store",
                storeCode: "MAIN",
                storeAddressLine: "12 MG Road",
                storeCity: "Bengaluru",
                storeState: "Karnataka",
                storePostalCode: "560001",
                storeGstin: "29ABCDE1234F1Z5",
                cashierName: "Asha",
                customer: null,
                items: [
                  {
                    id: "si-1",
                    name: "Cotton Shirt",
                    sku: "SHIRT-M-BLUE",
                    quantity: 1,
                    unitPriceMinor: 129900,
                    lineTotalMinor: 116910,
                    size: "M",
                    colour: "Blue",
                  },
                ],
                payments: [{ method: "CASH", status: "COMPLETED", amountMinor: 116910, reference: null }],
              },
            },
          },
        ],
      },
      {
        path: "/api/v1/sales",
        method: "POST",
        replies: [
          {
            kind: "ok",
            status: 201,
            body: {
              sale: {
                ...SALE,
                totalMinor: 116910,
                subtotalMinor: 111343,
                taxMinor: 5567,
                discountMinor: 12990,
                paidMinor: 116910,
              },
              duplicate: false,
            },
          },
        ],
      },
    ]);

    render(
      <PosTerminal
        storeName="Main Store"
        storeCode="MAIN"
        cashierName="Asha"
        mayGiveLargeDiscount={true}
        gstRegistered
      />,
    );

    await user.type(screen.getByLabelText(/^search products$/i), "8901234567890{Enter}");
    const lineDiscountBtn = await screen.findByRole("button", { name: /^apply discount on cotton shirt$/i });
    await user.click(lineDiscountBtn);

    await user.click(screen.getByRole("button", { name: "10%" }));
    await user.click(screen.getByRole("button", { name: "Minor flaw" }));
    await user.click(screen.getByRole("button", { name: /^apply discount$/i }));

    await user.click(document.getElementById("complete-sale-btn") as HTMLButtonElement);

    const successDialog = await screen.findByTestId("sale-success");
    const post = stub.calls.find((c) => c.url === "/api/v1/sales" && c.method === "POST");
    expect(post).toBeDefined();
    expect(post?.body).toMatchObject({
      lines: [{ variantId: "var-1", quantity: 1, unitPriceMinor: 129900 }],
      discountMinor: 12990,
      discountReason: "Minor flaw",
    });

    await waitFor(() => expect(screen.getByTestId("receipt-gstin").textContent).toContain("29ABCDE1234F1Z5"));

    const returnLink = within(successDialog).getByTestId("success-return") as HTMLAnchorElement;
    const exchangeLink = within(successDialog).getByTestId("success-exchange") as HTMLAnchorElement;
    expect(returnLink.getAttribute("href")).toBe("/sales/sale-1/return");
    expect(exchangeLink.getAttribute("href")).toBe("/sales/sale-1/exchange");
  });
});
