import { describe, it, expect, vi, beforeEach } from "vitest";
import { isTextEntry, handlePosKeyDown, type PosKeyboardHandlers } from "../client/pos/usePosKeyboard";

describe("POS Keyboard and Barcode Scanner Engine", () => {
  let handlers: PosKeyboardHandlers;

  beforeEach(() => {
    handlers = {
      onSearchFocus: vi.fn(),
      onBarcodeFocus: vi.fn(),
      onHoldBill: vi.fn(),
      onRetrieveBill: vi.fn(),
      onCustomerSelect: vi.fn(),
      onOffersToggle: vi.fn(),
      onSalespersonToggle: vi.fn(),
      onCompleteSale: vi.fn(),
      onQuickCash: vi.fn(),
      onQuickUpi: vi.fn(),
      onQuickCard: vi.fn(),
      onHelpToggle: vi.fn(),
      onEscape: vi.fn(),
      onBarcodeScan: vi.fn(),
    };
  });

  describe("isTextEntry helper", () => {
    it("identifies input and textarea elements", () => {
      const input = document.createElement("input");
      const textarea = document.createElement("textarea");
      const button = document.createElement("button");
      const div = document.createElement("div");

      expect(isTextEntry(input)).toBe(true);
      expect(isTextEntry(textarea)).toBe(true);
      expect(isTextEntry(button)).toBe(false);
      expect(isTextEntry(div)).toBe(false);
      expect(isTextEntry(null)).toBe(false);
    });

    it("treats buttons, checkboxes, and radios as non-text entry", () => {
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      const radio = document.createElement("input");
      radio.type = "radio";
      const submit = document.createElement("input");
      submit.type = "submit";

      expect(isTextEntry(checkbox)).toBe(false);
      expect(isTextEntry(radio)).toBe(false);
      expect(isTextEntry(submit)).toBe(false);
    });
  });

  describe("F-Key Shortcut Dispatching", () => {
    it("handles F1 to focus search", () => {
      const event = new KeyboardEvent("keydown", { key: "F1", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onSearchFocus).toHaveBeenCalledOnce();
    });

    it("handles F2 to focus barcode scanner", () => {
      const event = new KeyboardEvent("keydown", { key: "F2", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onBarcodeFocus).toHaveBeenCalledOnce();
    });

    it("handles F3 to hold bill", () => {
      const event = new KeyboardEvent("keydown", { key: "F3", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onHoldBill).toHaveBeenCalledOnce();
    });

    it("handles F4 to retrieve bill", () => {
      const event = new KeyboardEvent("keydown", { key: "F4", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onRetrieveBill).toHaveBeenCalledOnce();
    });

    it("handles F5 to select/create customer", () => {
      const event = new KeyboardEvent("keydown", { key: "F5", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onCustomerSelect).toHaveBeenCalledOnce();
    });

    it("handles F6 for offers and counter schemes", () => {
      const event = new KeyboardEvent("keydown", { key: "F6", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onOffersToggle).toHaveBeenCalledOnce();
    });

    it("handles F7 for salesperson attribution", () => {
      const event = new KeyboardEvent("keydown", { key: "F7", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onSalespersonToggle).toHaveBeenCalledOnce();
    });

    it("handles F8 to complete sale", () => {
      const event = new KeyboardEvent("keydown", { key: "F8", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onCompleteSale).toHaveBeenCalledOnce();
    });

    it("handles F9 for quick cash tender", () => {
      const event = new KeyboardEvent("keydown", { key: "F9", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onQuickCash).toHaveBeenCalledOnce();
    });

    it("handles F10 for quick UPI tender", () => {
      const event = new KeyboardEvent("keydown", { key: "F10", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onQuickUpi).toHaveBeenCalledOnce();
    });

    it("handles F11 for quick card tender", () => {
      const event = new KeyboardEvent("keydown", { key: "F11", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onQuickCard).toHaveBeenCalledOnce();
    });

    it("handles F12 for keyboard help reference", () => {
      const event = new KeyboardEvent("keydown", { key: "F12", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onHelpToggle).toHaveBeenCalledOnce();
    });

    it("handles Escape to dismiss active modal or clear selection", () => {
      const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
      const prevented = handlePosKeyDown(event, handlers, null);
      expect(prevented).toBe(true);
      expect(handlers.onEscape).toHaveBeenCalledOnce();
    });
  });

  describe("Barcode Scanner Keyboard Wedge Interception", () => {
    it("redirects printable characters to scanner input when focus is on a non-text element", () => {
      const scanInput = document.createElement("input");
      document.body.appendChild(scanInput);
      const button = document.createElement("button");
      document.body.appendChild(button);
      button.focus();

      const event = new KeyboardEvent("keydown", {
        key: "8",
        cancelable: true,
      });

      const focusSpy = vi.spyOn(scanInput, "focus");
      handlePosKeyDown(event, handlers, scanInput);

      expect(focusSpy).toHaveBeenCalled();
      document.body.removeChild(scanInput);
      document.body.removeChild(button);
    });

    it("leaves keys alone when focus is already in another text input", () => {
      const scanInput = document.createElement("input");
      const otherInput = document.createElement("input");
      document.body.appendChild(scanInput);
      document.body.appendChild(otherInput);
      otherInput.focus();

      const event = new KeyboardEvent("keydown", {
        key: "A",
        cancelable: true,
      });

      const focusSpy = vi.spyOn(scanInput, "focus");
      handlePosKeyDown(event, handlers, scanInput);

      // Should not steal focus from active other input
      expect(focusSpy).not.toHaveBeenCalled();
      document.body.removeChild(scanInput);
      document.body.removeChild(otherInput);
    });
  });
});
