import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QuickCashCalculator, calculateCashSuggestions } from "../client/pos/QuickCashCalculator";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("QuickCashCalculator Component & Logic", () => {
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

  describe("calculateCashSuggestions helper", () => {
    it("suggests next rounded amounts above total", () => {
      // For total of ₹340 (34000 minor)
      const suggestions = calculateCashSuggestions(34000);
      expect(suggestions).toContain(350);
      expect(suggestions).toContain(400);
      expect(suggestions).toContain(500);
    });

    it("handles large bill totals without duplicate suggestions", () => {
      const suggestions = calculateCashSuggestions(185000); // ₹1,850
      expect(suggestions).toContain(1900);
      expect(suggestions).toContain(2000);
      expect(new Set(suggestions).size).toBe(suggestions.length);
    });
  });

  describe("UI Rendering & Cash Calculations", () => {
    it("renders change due prominently when cash received exceeds total", async () => {
      const onChange = vi.fn();
      await act(async () => {
        root.render(
          createElement(QuickCashCalculator, {
            totalMinor: 45000, // ₹450.00
            amountReceived: 500, // ₹500.00
            onAmountChange: onChange,
          })
        );
      });

      expect(container.textContent).toContain("Change to Return");
      expect(container.textContent).toContain("₹50.00");
    });

    it("renders short by warning when cash received is less than total", async () => {
      const onChange = vi.fn();
      await act(async () => {
        root.render(
          createElement(QuickCashCalculator, {
            totalMinor: 50000, // ₹500.00
            amountReceived: 400, // ₹400.00
            onAmountChange: onChange,
          })
        );
      });

      expect(container.textContent).toContain("Short by");
      expect(container.textContent).toContain("₹100.00");
    });

    it("renders exact amount received when tendered matches bill total", async () => {
      const onChange = vi.fn();
      await act(async () => {
        root.render(
          createElement(QuickCashCalculator, {
            totalMinor: 50000, // ₹500.00
            amountReceived: 500, // ₹500.00
            onAmountChange: onChange,
          })
        );
      });

      expect(container.textContent).toContain("Exact Amount");
    });

    it("clicking quick note button calls onAmountChange with preset value", async () => {
      const onChange = vi.fn();
      await act(async () => {
        root.render(
          createElement(QuickCashCalculator, {
            totalMinor: 35000, // ₹350.00
            amountReceived: null,
            onAmountChange: onChange,
          })
        );
      });

      const buttons = container.querySelectorAll("button");
      const exactBtn = Array.from(buttons).find((b) => b.textContent?.includes("Exact"));
      expect(exactBtn).toBeDefined();

      act(() => {
        exactBtn?.click();
      });

      expect(onChange).toHaveBeenCalledWith(350);
    });
  });
});
