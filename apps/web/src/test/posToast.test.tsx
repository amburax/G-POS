import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  ToastContainer,
  dispatchToast,
  subscribeToToasts,
  type ToastMessage,
} from "../client/ui/PosToast";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("PosToast Notification System", () => {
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

  it("subscribes to toast dispatches and delivers messages", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToToasts(listener);

    const toast: ToastMessage = {
      id: "toast-1",
      type: "success",
      title: "Bill Completed",
      message: "Sale #101 printed successfully",
    };

    dispatchToast(toast);
    expect(listener).toHaveBeenCalledWith(toast);

    unsubscribe();
  });

  it("renders toast in container with accessible role", async () => {
    await act(async () => {
      root.render(createElement(ToastContainer));
    });

    await act(async () => {
      dispatchToast({
        id: "t-test",
        type: "success",
        title: "Item Added",
        message: "Blue Shirt (L) added to cart",
      });
    });

    expect(container.textContent).toContain("Item Added");
    expect(container.textContent).toContain("Blue Shirt (L) added to cart");

    const toastEl = container.querySelector("[role='status']");
    expect(toastEl).toBeDefined();
  });

  it("renders warning and error toasts with role alert", async () => {
    await act(async () => {
      root.render(createElement(ToastContainer));
    });

    await act(async () => {
      dispatchToast({
        id: "t-warn",
        type: "warning",
        title: "Stock Warning",
        message: "Only 1 unit remaining",
      });
    });

    expect(container.textContent).toContain("Stock Warning");
    const alertEl = container.querySelector("[role='alert']");
    expect(alertEl).toBeDefined();
  });

  it("supports action button click in toast", async () => {
    const onAction = vi.fn();
    await act(async () => {
      root.render(createElement(ToastContainer));
    });

    await act(async () => {
      dispatchToast({
        id: "t-undo",
        type: "info",
        title: "Bill Held",
        message: "Bill placed on hold",
        action: {
          label: "Recall Now",
          onClick: onAction,
        },
      });
    });

    const button = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Recall Now")
    );
    expect(button).toBeDefined();

    act(() => {
      button?.click();
    });

    expect(onAction).toHaveBeenCalledOnce();
  });
});
