import * as React from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "./render";

vi.mock("next/link", () => ({
  default: ({ children, href, className, ...rest }: any) => (
    <a href={href} className={className} {...rest}>
      {children}
    </a>
  ),
}));

import { MarketingPanel } from "@/app/auth/login/_components/MarketingPanel";
import { CommerceClient } from "@/app/(app)/commerce/CommerceClient";
import { AiCommandCenterClient } from "@/app/(app)/ai/AiCommandCenterClient";

beforeEach(() => cleanup());

describe("Group 7 fixes: Auth MarketingPanel, Commerce, and AI shop language", () => {
  test("MarketingPanel places decorative capability cards in a non-overlapping right column", () => {
    const { container } = render(<MarketingPanel />);
    const decor = container.querySelector("[aria-hidden='true'].flex-col");
    expect(decor).toBeTruthy();
    expect(decor?.textContent).toContain("One Platform");
    expect(decor?.textContent).toContain("Sales Trends");
    expect(decor?.textContent).toContain("Multi-Channel");
    for (const card of Array.from(decor!.children)) {
      expect((card as HTMLElement).className).not.toContain("absolute");
    }
  });

  test("CommerceClient replaces developer jargon with plain shop wording", () => {
    render(
      <CommerceClient
        initialChannels={[]}
        availableVariants={[]}
        recentMarketplaceOrders={[]}
      />,
    );

    expect(screen.queryByText(/Phase 6 & 8/i)).toBeNull();
    expect(screen.queryByText(/AES-256-GCM/i)).toBeNull();
    expect(screen.queryByText(/Orchestration Hub/i)).toBeNull();
    expect(screen.getByText("Flipkart Store Connection")).toBeTruthy();
    expect(screen.getByText("Encrypted")).toBeTruthy();
  });

  test("AiCommandCenterClient removes Phase 12 and L3 Owner jargon", () => {
    render(
      <AiCommandCenterClient
        hasAiKey={false}
        initialFacts={{
          storeName: "Main Store",
          tradingDay: "2027-01-02",
          todaySales: { totalMinor: 2573410, billCount: 11, itemsSold: 16 },
          inventoryAlerts: { outOfStockCount: 1, lowStockCount: 2, topAtRisk: [] },
          khataDueAlerts: { totalOutstandingMinor: 0, overdueCount: 0, topOverdue: [] },
          topSellingToday: [],
        } as any}
      />,
    );

    expect(screen.queryByText(/Phase 12/i)).toBeNull();
    expect(screen.queryByText(/Zero hallucinations/i)).toBeNull();
    expect(screen.getByText("Daily Shop Briefing")).toBeTruthy();
    expect(screen.getByText("Store Data Only")).toBeTruthy();
  });
});
