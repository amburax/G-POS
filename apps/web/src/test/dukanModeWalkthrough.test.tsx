import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { POS_TRANSLATIONS } from "../app/(app)/pos/posI18n";
import { isSoundEnabled, setSoundEnabled } from "../client/pos/posSound";
import { QuickCashCalculator } from "../client/pos/QuickCashCalculator";
import { CartMobileDrawer } from "../client/pos/CartMobileDrawer";
import { GarmentMatrixModal, buildStyleGroups } from "../app/(app)/pos/GarmentMatrixModal";
import { AlterationModal } from "../app/(app)/pos/AlterationModal";
import { UpiQrModal } from "../app/(app)/pos/UpiQrModal";
import { BarcodeTagModal } from "../app/(app)/pos/BarcodeTagModal";
import { TillShiftModal } from "../app/(app)/pos/TillShiftModal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Dukan Mode End-to-End Component Walkthrough", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    window.localStorage.clear();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it("provides matching English and Hindi dictionaries for Dukan Mode", () => {
    const enKeys = Object.keys(POS_TRANSLATIONS.en).sort();
    const hiKeys = Object.keys(POS_TRANSLATIONS.hi).sort();
    expect(hiKeys).toEqual(enKeys);
    expect(POS_TRANSLATIONS.hi.cash).toContain("रोकड़ा");
    expect(POS_TRANSLATIONS.hi.udharKhata).toContain("खाता");
    expect(POS_TRANSLATIONS.hi.completeSale).toContain("बिल पक्का करें");
  });

  it("persists POS audio soundbox toggle in localStorage", () => {
    expect(isSoundEnabled()).toBe(true);
    setSoundEnabled(false);
    expect(isSoundEnabled()).toBe(false);
    setSoundEnabled(true);
    expect(isSoundEnabled()).toBe(true);
  });

  it("renders Chillar Saver in QuickCashCalculator in English and Hindi", async () => {
    const onAmountChange = vi.fn();

    await act(async () => {
      root.render(
        createElement(QuickCashCalculator, {
          totalMinor: 48700, // ₹487
          amountReceived: null,
          onAmountChange,
          lang: "en",
        }),
      );
    });

    expect(container.textContent).toContain("Chillar Saver");
    expect(container.textContent).toContain("Ask ₹507");

    const chillarBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Ask ₹507"),
    );
    expect(chillarBtn).toBeDefined();
    await act(async () => {
      chillarBtn!.click();
    });
    expect(onAmountChange).toHaveBeenCalledWith(507);

    await act(async () => {
      root.render(
        createElement(QuickCashCalculator, {
          totalMinor: 48700,
          amountReceived: 507,
          onAmountChange,
          lang: "hi",
        }),
      );
    });

    expect(container.textContent).toContain("चिल्लर बचत");
    expect(container.textContent).toContain("वापस करें (Change)");
  });

  it("renders bilingual labels in CartMobileDrawer", async () => {
    await act(async () => {
      root.render(
        createElement(CartMobileDrawer, {
          itemCount: 2,
          totalMinor: 199900,
          isOpen: false,
          onOpenChange: vi.fn(),
          lang: "hi",
          children: createElement("div", null, "Cart Body"),
        }),
      );
    });

    expect(container.textContent).toContain("झोली देखें व भुगतान करें");
  });

  it("builds real catalog Size x Colour matrix groups and selects live variant", async () => {
    const hits = [
      {
        variantId: "var-m-wht",
        productId: "prod-1",
        productName: "Classic Oxford Shirt",
        imageUrl: null,
        sku: "OXF-M-WHT",
        barcode: "890111",
        size: "M",
        colour: "White",
        priceMinor: 149900,
        taxRateBp: 500,
        taxRateMode: "APPAREL_SLAB" as const,
        taxTreatment: "TAXABLE",
        stockQuantity: 7,
      },
      {
        variantId: "var-l-nvy",
        productId: "prod-1",
        productName: "Classic Oxford Shirt",
        imageUrl: null,
        sku: "OXF-L-NVY",
        barcode: "890112",
        size: "L",
        colour: "Navy Blue",
        priceMinor: 149900,
        taxRateBp: 500,
        taxRateMode: "APPAREL_SLAB" as const,
        taxTreatment: "TAXABLE",
        stockQuantity: 0,
      },
    ];

    const groups = buildStyleGroups(hits);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.sizes).toEqual(["M", "L"]);
    expect(groups[0]?.colours).toEqual(["White", "Navy Blue"]);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/catalog/search")) {
          return new Response(JSON.stringify({ status: "ok", results: hits }), { status: 200 });
        }
        return new Response(JSON.stringify({ categories: [{ value: "Shirts", count: 2 }] }), {
          status: 200,
        });
      }),
    );

    const onSelectVariant = vi.fn();
    await act(async () => {
      root.render(
        createElement(GarmentMatrixModal, {
          open: true,
          onClose: vi.fn(),
          lang: "en",
          onSelectVariant,
          cartVariants: { "var-m-wht": 1 },
        }),
      );
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).toContain("Classic Oxford Shirt");
    expect(container.textContent).toContain("7 left");
    expect(container.textContent).toContain("OOS");

    const cellButtons = Array.from(container.querySelectorAll<HTMLButtonElement>("td button"));
    const inStockBtn = cellButtons.find((b) => b.textContent?.includes("7 left"));
    expect(inStockBtn).toBeDefined();
    await act(async () => {
      inStockBtn!.click();
    });
    expect(onSelectVariant).toHaveBeenCalledWith(expect.objectContaining({ variantId: "var-m-wht" }));
  });

  it("saves garment alteration details and previews 2-part tailor slip", async () => {
    const onSaveAlteration = vi.fn();
    await act(async () => {
      root.render(
        createElement(AlterationModal, {
          open: true,
          onClose: vi.fn(),
          lang: "en",
          storeName: "Flagship Store",
          cartLines: [
            {
              variantId: "v-1",
              productName: "Chino Trouser",
              sku: "CHN-32-KHK",
              size: "32",
              colour: "Khaki",
            },
          ],
          onSaveAlteration,
        }),
      );
    });

    const previewBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Preview Tailor Slip"),
    );
    expect(previewBtn).toBeDefined();
    await act(async () => {
      previewBtn!.click();
    });
    expect(container.textContent).toContain("PART 1: MASTER TAILOR JOB CARD");
    expect(container.textContent).toContain("PART 2: CUSTOMER CLAIM TOKEN");

    const backBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Back to Details"),
    );
    await act(async () => {
      backBtn!.click();
    });

    const saveBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Save Alteration Note"),
    );
    await act(async () => {
      saveBtn!.click();
    });
    expect(onSaveAlteration).toHaveBeenCalledWith(
      "v-1",
      expect.objectContaining({ serviceType: "Trouser Length / Hemming" }),
    );
  });

  it("renders UpiQrModal with configurable store VPA and switches to UPI tender", async () => {
    window.localStorage.setItem("amburax_store_upi_vpa", "fashionhub@okaxis");
    const onSelectUpiTender = vi.fn();

    await act(async () => {
      root.render(
        createElement(UpiQrModal, {
          open: true,
          onClose: vi.fn(),
          lang: "en",
          totalMinor: 149900,
          storeName: "Fashion Hub",
          billNumber: "POS-001",
          onSelectUpiTender,
        }),
      );
    });

    expect(container.textContent).toContain("fashionhub@okaxis");
    expect(container.querySelector('svg[aria-label="Digital Receipt QR Code"]')).not.toBeNull();

    const useUpiBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Use UPI Tender"),
    );
    await act(async () => {
      useUpiBtn!.click();
    });
    expect(onSelectUpiTender).toHaveBeenCalledOnce();
  });

  it("switches Hang-Tag and Sticker previews in BarcodeTagModal", async () => {
    await act(async () => {
      root.render(
        createElement(BarcodeTagModal, {
          open: true,
          onClose: vi.fn(),
          lang: "en",
          tagData: {
            productName: "Pure Linen Shirt",
            sku: "LIN-L-BG",
            barcode: "8901234567890",
            size: "L",
            colour: "Beige",
            priceMinor: 229900,
          },
          storeName: "Amburax Store",
        }),
      );
    });

    expect(container.textContent).toContain("Hang-Tag 75×50mm");
    const stickerBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Sticker"),
    );
    await act(async () => {
      stickerBtn!.click();
    });
    expect(container.textContent).toContain("Label 50×25mm");
  });

  it("opens real server POS session & opening float in TillShiftModal", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/v1/pos/devices")) {
        return new Response(
          JSON.stringify({
            status: "ok",
            devices: [{ id: "dev-1", name: "Counter 1", code: "POS-01", status: "ACTIVE" }],
          }),
          { status: 200 },
        );
      }
      if (url === "/api/v1/pos/sessions" && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            status: "ok",
            session: { id: "sess-1", openedAt: "2026-12-13T09:00:00Z", posDeviceId: "dev-1" },
          }),
          { status: 201 },
        );
      }
      if (url.includes("/opening-cash")) {
        return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const onSessionUpdated = vi.fn();
    await act(async () => {
      root.render(
        createElement(TillShiftModal, {
          open: true,
          onClose: vi.fn(),
          lang: "en",
          storeName: "Main Store",
          cashierName: "Asha",
          activeSession: null,
          onSessionUpdated,
        }),
      );
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).toContain("Counter 1 (POS-01)");
    const form = container.querySelector("form");
    expect(form).not.toBeNull();
    await act(async () => {
      form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(onSessionUpdated).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "sess-1",
        deviceId: "dev-1",
        openingFloatMinor: 200000,
      }),
    );
  });
});
