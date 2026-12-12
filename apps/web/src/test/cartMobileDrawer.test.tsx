import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CartMobileDrawer, type CartMobileDrawerProps } from "../client/pos/CartMobileDrawer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("CartMobileDrawer Component", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const defaultProps: CartMobileDrawerProps = {
    itemCount: 3,
    totalMinor: 149900, // ₹1,499.00
    isOpen: false,
    onOpenChange: vi.fn(),
    children: createElement("div", { id: "cart-content" }, "Cart Content Body"),
  };

  it("renders floating bottom bar on mobile viewports with item count and total", async () => {
    await act(async () => {
      root.render(createElement(CartMobileDrawer, defaultProps));
    });

    expect(container.textContent).toContain("3 items");
    expect(container.textContent).toContain("₹1,499.00");
    const openBtn = container.querySelector("button[aria-haspopup='dialog']");
    expect(openBtn).toBeDefined();
  });

  it("clicking the floating bar button calls onOpenChange(true)", async () => {
    const onOpenChange = vi.fn();
    await act(async () => {
      root.render(
        createElement(CartMobileDrawer, {
          ...defaultProps,
          onOpenChange,
        })
      );
    });

    const openBtn = container.querySelector("button[aria-haspopup='dialog']") as HTMLButtonElement;
    act(() => {
      openBtn?.click();
    });

    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it("renders full sheet dialog when isOpen is true", async () => {
    await act(async () => {
      root.render(
        createElement(CartMobileDrawer, {
          ...defaultProps,
          isOpen: true,
        })
      );
    });

    const dialog = container.querySelector("[role='dialog']");
    expect(dialog).toBeDefined();
    expect(container.querySelector("#cart-content")).toBeDefined();
    expect(container.textContent).toContain("Cart Content Body");
  });

  it("clicking the close button in the open drawer calls onOpenChange(false)", async () => {
    const onOpenChange = vi.fn();
    await act(async () => {
      root.render(
        createElement(CartMobileDrawer, {
          ...defaultProps,
          isOpen: true,
          onOpenChange,
        })
      );
    });

    const closeBtn = container.querySelector("button[aria-label='Close cart drawer']") as HTMLButtonElement;
    expect(closeBtn).toBeDefined();

    act(() => {
      closeBtn?.click();
    });

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
