import { describe, expect, it, vi } from "vitest";
import { render, screen } from "./render";
import { CustomerActions, CustomerToolbar } from "@/app/(app)/customers/CustomerClient";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("Customers & Khata Group 5 fixes", () => {
  it("renders high-contrast Add Customer and working Import / Export link in CRM header", () => {
    render(<CustomerActions variant="crm" />);

    const addBtn = screen.getByRole("button", { name: /add customer/i });
    expect(addBtn.className).toContain("bg-primary");
    expect(addBtn.className).toContain("text-white");
    expect(addBtn.className).not.toContain("bg-brand");

    const importLink = screen.getByRole("link", { name: /import \/ export/i }) as HTMLAnchorElement;
    expect(importLink.getAttribute("href")).toBe("/settings/import");
    expect(screen.queryByText(/not available yet/i)).toBeNull();
  });

  it("renders readable Add Customer and Collect Payment link in Khata header without fake disabled New Khata button", () => {
    render(<CustomerActions variant="khata" />);

    const collectLink = screen.getByRole("link", { name: /collect payment/i }) as HTMLAnchorElement;
    expect(collectLink.getAttribute("href")).toBe("/khata/collect");
    expect(collectLink.className).toContain("bg-primary");

    const addBtn = screen.getByRole("button", { name: /add customer/i });
    expect(addBtn.className).toContain("text-slate-800");
    expect(screen.queryByRole("button", { name: /new khata/i })).toBeNull();
  });

  it("CustomerToolbar active tab uses real primary underline without undefined bg-brand", () => {
    render(<CustomerToolbar initialQuery="" initialType="" total={10} />);
    const allTab = screen.getByRole("tab", { name: /all customers/i });
    expect(allTab.className).toContain("after:bg-primary");
    expect(allTab.className).not.toContain("bg-brand");
    expect(screen.queryByRole("button", { name: /more filters/i })).toBeNull();
  });
});
