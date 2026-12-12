"use client";

import { useEffect, type RefObject } from "react";

export interface PosKeyboardHandlers {
  onSearchFocus?: () => void;
  onBarcodeFocus?: () => void;
  onHoldBill?: () => void;
  onRetrieveBill?: () => void;
  onCustomerSelect?: () => void;
  onOffersToggle?: () => void;
  onSalespersonToggle?: () => void;
  onCompleteSale?: () => void;
  onQuickCash?: () => void;
  onQuickUpi?: () => void;
  onQuickCard?: () => void;
  onHelpToggle?: () => void;
  onEscape?: () => void;
  onBarcodeScan?: (barcode: string) => void;
}

/**
 * Checks whether an element is an active text entry control.
 */
export function isTextEntry(element: Element | null): boolean {
  if (!element) return false;
  if (element instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "submit", "reset"].includes(element.type);
  }
  if (element instanceof HTMLTextAreaElement) return true;
  if (element instanceof HTMLElement && element.isContentEditable) return true;
  return false;
}

/**
 * Processes a keydown event for POS shortcuts and barcode keyboard-wedge input.
 * Returns true if the event was handled and default was prevented.
 */
export function handlePosKeyDown(
  event: KeyboardEvent,
  handlers: PosKeyboardHandlers,
  scanInput: HTMLInputElement | null
): boolean {
  const { key, ctrlKey, metaKey, altKey } = event;

  // F-Key shortcuts
  switch (key) {
    case "F1":
      event.preventDefault();
      handlers.onSearchFocus?.();
      return true;
    case "F2":
      event.preventDefault();
      handlers.onBarcodeFocus?.();
      return true;
    case "F3":
      event.preventDefault();
      handlers.onHoldBill?.();
      return true;
    case "F4":
      event.preventDefault();
      handlers.onRetrieveBill?.();
      return true;
    case "F5":
      event.preventDefault();
      handlers.onCustomerSelect?.();
      return true;
    case "F6":
      event.preventDefault();
      handlers.onOffersToggle?.();
      return true;
    case "F7":
      event.preventDefault();
      handlers.onSalespersonToggle?.();
      return true;
    case "F8":
      event.preventDefault();
      handlers.onCompleteSale?.();
      return true;
    case "F9":
      event.preventDefault();
      handlers.onQuickCash?.();
      return true;
    case "F10":
      event.preventDefault();
      handlers.onQuickUpi?.();
      return true;
    case "F11":
      event.preventDefault();
      handlers.onQuickCard?.();
      return true;
    case "F12":
      event.preventDefault();
      handlers.onHelpToggle?.();
      return true;
    case "Escape":
      event.preventDefault();
      handlers.onEscape?.();
      return true;
    default:
      break;
  }

  // Keyboard wedge scanner interception:
  // If a printable single character is pressed, no modifier keys are held,
  // and focus is currently on a non-text element (e.g. background, button, tab),
  // automatically redirect focus to the scanner input so scans are not dropped.
  if (
    key.length === 1 &&
    key !== " " &&
    !ctrlKey &&
    !metaKey &&
    !altKey &&
    scanInput &&
    !scanInput.disabled &&
    !isTextEntry(document.activeElement)
  ) {
    scanInput.focus();
    return false; // let the browser type the character into the newly focused input
  }

  return false;
}

/**
 * React hook that binds POS keyboard shortcuts and intercepts hardware barcode scanners.
 */
export function usePosKeyboard(
  handlers: PosKeyboardHandlers,
  scanInputRef?: RefObject<HTMLInputElement | null>
) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      handlePosKeyDown(event, handlers, scanInputRef?.current || null);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handlers, scanInputRef]);
}
