import * as React from "react";
import { act } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "./render";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, className, ...rest }: any) => (
    <a href={href} className={className} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "tok" }) }),
}));

vi.mock("@/lib/env", () => ({
  env: { SESSION_COOKIE_NAME: "gpos_session" },
}));

vi.mock("@/lib/safeLog", () => ({
  logError: vi.fn(),
}));

vi.mock("@/components/inventory/VariantSearchPicker", () => ({
  VariantSearchPicker: () => <div data-testid="variant-picker" />,
}));

vi.mock("@/app/(app)/products/gst/actions", () => ({
  bulkGstAction: async () => ({ status: "idle", message: "" }),
}));

vi.mock("@/server/sales/posContext", () => ({
  resolvePosContext: async () => ({
    status: "ok",
    context: {
      tenantId: "t1",
      storeId: "s1",
      storeName: "Main Store",
      storeCode: "MAIN",
      tenantRole: "OWNER",
      membershipRole: "STORE_MANAGER",
      userId: "u1",
      userName: "Owner",
    },
  }),
}));

vi.mock("@/server/reports/salesReport", async () => {
  const actual = await vi.importActual<typeof import("@/server/reports/salesReport")>("@/server/reports/salesReport");
  return {
    ...actual,
    canViewReports: () => true,
    getSalesReport: async () => ({
      range: {
        fromKey: "2026-12-31",
        toKey: "2027-01-01",
        from: new Date("2026-12-30T18:30:00Z"),
        to: new Date("2027-01-01T18:30:00Z"),
        days: 2,
      },
      billCount: 1,
      netSalesMinor: 50_000,
      taxMinor: 2_381,
      itemsSold: 1,
      averageBillMinor: 50_000,
      voidedCount: 0,
      returnCount: 0,
      refundMinor: 0,
      daily: [
        { key: "2026-12-31", billCount: 0, netSalesMinor: 0 },
        { key: "2027-01-01", billCount: 1, netSalesMinor: 50_000 },
      ],
      payments: [{ key: "CASH", label: "Cash", amountMinor: 50_000, count: 1 }],
      cashiers: [{ key: "u1", label: "Owner", amountMinor: 50_000, count: 1 }],
      categories: [],
      uncategorisedMinor: 50_000,
      products: [],
      customers: [],
      walkInMinor: 50_000,
      profit: {
        revenueExTaxMinor: 47_619,
        costMinor: 25_000,
        profitMinor: 22_619,
        marginBp: 4_750,
        netProfitAfterReturnsMinor: 22_619,
        netMarginBp: 4_750,
        costedUnits: 1,
        uncostedUnits: 0,
      },
    }),
  };
});

vi.mock("@/server/pos/cashRegister", () => ({
  todayIst: () => "2027-01-02",
  listDayClose: async () => ({
    date: "2027-01-02",
    registers: [],
    totals: { bills: 0, cashMinor: 0, upiMinor: 0, cardMinor: 0, creditMinor: 0, expectedCashMinor: 0, differenceMinor: 0 },
  }),
}));

import { BulkGstForm } from "@/app/(app)/products/gst/BulkGstForm";
import { ReceiveStockForm } from "@/app/(app)/inventory/receipts/new/ReceiveStockForm";
import ReportsPage from "@/app/(app)/reports/page";
import DayClosePage from "@/app/(app)/cash/day-close/page";

beforeEach(() => cleanup());

describe("Group 6 fixes: Reports, Day Close, Receive Stock, Bulk GST", () => {
  test("ReportsPage renders zero-sale daily bar with width: 0% and no amb-line-in transform override", async () => {
    const ui = await ReportsPage({ searchParams: Promise.resolve({}) });
    const { container } = render(ui);

    expect(container.querySelector(".amb-line-in")).toBeNull();
    const zeroRow = screen.getByText(/31 Dec/).closest("tr") as HTMLElement;
    const zeroBar = zeroRow.querySelector("div.bg-primary") as HTMLElement;
    expect(zeroBar.style.width).toBe("0%");

    const activeRow = screen.getByText(/1 Jan/).closest("tr") as HTMLElement;
    const activeBar = activeRow.querySelector("div.bg-primary") as HTMLElement;
    expect(activeBar.style.width).toBe("100%");
  });

  test("DayClosePage empty state links to open cash shifts and clarifies refund breakdown", async () => {
    const ui = await DayClosePage({ searchParams: Promise.resolve({}) });
    render(ui);

    const openLink = screen.getByRole("link", { name: /view open cash shifts/i });
    expect(openLink.getAttribute("href")).toBe("/cash");
    expect(screen.queryByText(/cash refunds aren't tied to a till/i)).toBeNull();
    expect(screen.getByText(/itemized cash refunds/i)).toBeTruthy();
  });

  test("BulkGstForm labels disabled button clearly until products are ticked", async () => {
    render(
      <BulkGstForm
        rows={[{ id: "p1", name: "Linen Shirt", sku: "LIN-01", detail: "HSN 6205", price: "₹999.00" }]}
      />,
    );

    const submit = screen.getByRole("button", { name: /select products first/i }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    const checkbox = screen.getByRole("checkbox", { name: /linen shirt/i }) as HTMLInputElement;
    await act(async () => {
      checkbox.click();
    });
    expect(screen.getByRole("button", { name: /apply to 1 selected/i })).toBeTruthy();
  });

  test("ReceiveStockForm explains quantity in plain unit terms", () => {
    render(<ReceiveStockForm storeId="s1" />);
    expect(screen.getByText(/enter whole units received/i)).toBeTruthy();
    expect(screen.queryByText(/positive integer matching the base unit/i)).toBeNull();
  });
});
