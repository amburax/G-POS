import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent } from "@testing-library/dom";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, render, screen } from "./render";
import { GrnInwardScanner } from "@/app/(app)/purchases/orders/GrnInwardScanner";
import { PermissionsClient } from "@/app/(app)/settings/security/permissions/PermissionsClient";
import { formatDateOnly } from "@/app/(app)/sales/formatDateTime";

vi.mock("@/app/(app)/settings/security/permissions/actions", () => ({
  inviteStaffAction: vi.fn(),
  updateStaffRoleAction: vi.fn(),
  toggleStaffStatusAction: vi.fn(),
  updateModulePermissionsAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
});

describe("GrnInwardScanner inside an outer form", () => {
  it("scans SKU on Enter without rendering a nested form or submitting parent form", () => {
    const parentSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const onCountUpdate = vi.fn();

    const { container } = render(
      <form onSubmit={parentSubmit}>
        <GrnInwardScanner
          lines={[{ id: "line-1", name: "Shirt", sku: "SHIRT-M", due: 5 }]}
          counts={{}}
          onCountUpdate={onCountUpdate}
        />
      </form>,
    );

    expect(container.querySelectorAll("form")).toHaveLength(1);
    const input = screen.getByPlaceholderText(/scan barcode or enter sku/i);
    fireEvent.change(input, { target: { value: "SHIRT-M" } });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter" });

    expect(onCountUpdate).toHaveBeenCalledWith("line-1", 1);
    expect(parentSubmit).not.toHaveBeenCalled();
  });
});

describe("PermissionsClient deterministic date and plain role labels", () => {
  it("matches SSR markup on client render with DD MMM YYYY login date and plain-English store roles", () => {
    const lastLogin = new Date("2027-01-01T18:30:00.000Z"); // 2 Jan 2027 in Asia/Kolkata
    const props = {
      staff: [
        {
          id: "u-1",
          name: "Demo Manager",
          email: "manager@demo.amburax.test",
          tenantRole: "STAFF" as const,
          status: "ACTIVE" as const,
          lastLoginAt: lastLogin,
          createdAt: lastLogin,
          idleTimeoutMinutes: 30,
          hasApprovalPin: false,
          customModuleAccess: null,
          stores: [{ membershipId: "m-1", storeId: "s-1", storeName: "Main Store", storeCode: "MAIN", role: "STORE_MANAGER" }],
        },
      ],
      pendingInvitations: [],
      stores: [{ id: "s-1", name: "Main Store", code: "MAIN" }],
    };

    const ssrHtml = renderToStaticMarkup(<PermissionsClient {...props} />);
    render(<PermissionsClient {...props} />);

    const expectedDate = formatDateOnly(lastLogin);
    expect(ssrHtml).toContain(`Last login: ${expectedDate}`);
    expect(screen.getByText(new RegExp(`Last login: ${expectedDate}`))).toBeTruthy();
    expect(screen.getAllByText("Store Manager").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("STORE_MANAGER")).toBeNull();
  });
});
