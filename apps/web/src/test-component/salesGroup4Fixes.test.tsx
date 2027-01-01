import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { render, screen } from "./render";
import { ReturnForm } from "@/app/(app)/sales/[id]/return/ReturnForm";
import { ExchangeClient } from "@/app/(app)/sales/[id]/exchange/ExchangeClient";
import { stubApi } from "./apiStub";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

describe("Sales Group 4 fixes — returns & exchanges", () => {
  it("ReturnForm has no duplicate return-reason id and builds valid /sales/<id>/returns/<returnId> link", async () => {
    const user = userEvent.setup();
    stubApi([
      {
        path: "/api/v1/sales/sale-42/returns",
        method: "POST",
        replies: [
          {
            kind: "ok",
            status: 201,
            body: {
              saleReturn: {
                id: "ret-9",
                totalRefundMinor: 50000,
                erpSyncStatus: "PENDING",
                payments: [{ method: "CASH", amountMinor: 50000 }],
              },
              khataCreditMinor: 0,
              duplicate: false,
            },
          },
        ],
      },
    ]);

    render(
      <ReturnForm
        saleId="sale-42"
        billNumber="MAIN-0042"
        owedOnBillMinor={0}
        backHref="/sales/sale-42"
        tills={[{ id: "sess-1", label: "Main Till", cashMinor: 100000, mine: true }]}
        lines={[
          {
            id: "line-1",
            name: "Kurti",
            sku: "KRT-1",
            soldQuantity: 1,
            alreadyReturned: 0,
            returnableQuantity: 1,
            lineTotalMinor: 50000,
          },
        ]}
      />,
    );

    expect(document.querySelectorAll("#return-reason")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: /return one more kurti/i }));
    await user.click(screen.getByRole("button", { name: /refund this return/i }));

    const viewReturnLink = (await screen.findByRole("link", { name: /view return/i })) as HTMLAnchorElement;
    expect(viewReturnLink.getAttribute("href")).toBe("/sales/sale-42/returns/ret-9");
  });

  it("ExchangeClient shows Cash till selector and submits posSessionId on downgrade Cash exchange", async () => {
    const user = userEvent.setup();
    const stub = stubApi([
      {
        path: "/api/v1/catalog/search",
        replies: [
          {
            kind: "ok",
            body: {
              results: [
                {
                  variantId: "var-cheap",
                  productName: "Pocket Tee",
                  sku: "TEE-S",
                  priceMinor: 40000,
                  stockQuantity: 5,
                },
              ],
            },
          },
        ],
      },
      {
        path: "/api/v1/sales/sale-99/exchange",
        method: "POST",
        replies: [
          {
            kind: "ok",
            body: {
              exchange: {
                exchangeId: "EXC-1",
                returnCreditMinor: 90000,
                newSaleTotalMinor: 40000,
                netDifferenceMinor: -50000,
                newSale: { id: "sale-100" },
              },
            },
          },
        ],
      },
    ]);

    render(
      <ExchangeClient
        saleId="sale-99"
        billNumber="MAIN-0099"
        customerName={null}
        tills={[{ id: "sess-cash", label: "Main Till · Owner", cashMinor: 100000, mine: true }]}
        returnableLines={[
          {
            id: "item-1",
            name: "Shirt",
            sku: "SH-L",
            unitPriceMinor: 100000,
            lineTotalMinor: 90000, // net after ₹100 discount
            soldQuantity: 1,
            alreadyReturned: 0,
            returnableQuantity: 1,
          },
        ]}
      />,
    );

    // Return item -> preview uses net ₹900.00
    const plusBtns = screen.getAllByRole("button").filter((b) => b.querySelector("svg.lucide-plus"));
    await user.click(plusBtns[0]!);
    expect(document.body.textContent).toContain("₹900.00");

    // Search replacement ₹400 tee -> net refund -₹500.00
    await user.type(screen.getByPlaceholderText(/search replacement product/i), "Tee");
    await user.click(await screen.findByText("Pocket Tee"));

    // Select till dropdown appears because netDifferenceMinor < 0 && method === "CASH"
    expect(screen.getByLabelText("Paid from till")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /confirm & finalize exchange/i }));
    await screen.findByText(/Exchange Completed Successfully/i);

    const post = stub.calls.find((c) => c.url.endsWith("/exchange") && c.method === "POST");
    expect(post?.body).toMatchObject({ posSessionId: "sess-cash" });
  });
});
