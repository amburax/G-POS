import { describe, expect, it, vi } from "vitest";
import { extractSearchTokens } from "@/lib/searchNormalize";
import {
  computeChillarSaverSuggestions,
  computeSmartTenders,
} from "@/lib/cashChangeAssistant";
import { build80mmReceipt, buildTwoPartTailorSlip } from "@/lib/hardware/escposBuilder";
import {
  buildTspl50x25Sticker,
  buildTspl75x50HangTag,
  buildZpl75x50HangTag,
} from "@/lib/hardware/tsplHangTagBuilder";

describe("Dukan Utilities & Label Hardware Builders", () => {
  it("normalizes apostrophe and hyphen apparel search queries without splitting single SKUs", () => {
    const mens = extractSearchTokens("mens");
    expect(mens).toContain("men's");
    expect(mens).toContain("men");

    const tshirt = extractSearchTokens("tshirt");
    expect(tshirt).toContain("t-shirt");

    const curly = extractSearchTokens("Men’s Oxford");
    expect(curly).toContain("men's oxford");
    expect(curly).toContain("mens");

    const sku = extractSearchTokens("POLO-WHT-M");
    expect(sku).toEqual(["POLO-WHT-M", "polo-wht-m"]);
  });

  it("computes Chillar Saver tender suggestions for odd-rupee bills", () => {
    const for487 = computeChillarSaverSuggestions(48700, "en");
    expect(for487.some((s) => s.tenderAmount === 507 && s.changeDue === 20)).toBe(true);

    const for447 = computeChillarSaverSuggestions(44700, "hi");
    expect(for447.some((s) => s.tenderAmount === 457 && s.changeDue === 10)).toBe(true);
    expect(for447[0]?.label).toContain("लें");

    const smartList = computeSmartTenders(48700);
    expect(smartList[0]?.tenderAmount).toBe(487);
    expect(computeChillarSaverSuggestions(50000)).toEqual([]);
  });

  it("builds valid ESC/POS 80mm receipt & 2-part tailor slip with partial cut", () => {
    const receiptBytes = build80mmReceipt({
      storeName: "Amburax Studio",
      storeCode: "ST01",
      gstin: "27ABCDE1234F1Z5",
      addressLine: "12 MG Road",
      city: "Pune",
      state: "Maharashtra",
      billNumber: "SA-000101",
      completedAt: new Date("2026-12-13T10:30:00Z"),
      cashierName: "Rohan",
      items: [
        {
          name: "Linen Shirt",
          sku: "LIN-M",
          size: "M",
          colour: "White",
          quantity: 1,
          unitPriceMinor: 199900,
          lineTotalMinor: 199900,
        },
      ],
      subtotalMinor: 199900,
      discountMinor: 0,
      totalMinor: 199900,
      paidMinor: 200000,
      changeMinor: 100,
      payments: [{ method: "CASH", amountMinor: 200000 }],
    });
    const text = new TextDecoder().decode(receiptBytes);
    expect(receiptBytes[0]).toBe(0x1b); // ESC
    expect(text).toContain("TAX INVOICE");
    expect(text).toContain("Rs. 1,999.00");

    const tailorBytes = buildTwoPartTailorSlip({
      tokenNumber: "TK-101",
      billNumber: "SA-000101",
      storeName: "Amburax Studio",
      customerName: "Karan",
      garmentName: "Stretch Chinos",
      sku: "CHN-32",
      size: "32",
      colour: "Khaki",
      serviceType: "Hemming",
      measurements: "-1.5 inches",
      feeMinor: 0,
      bookedAt: new Date("2026-12-13T10:30:00Z"),
      promisedDelivery: new Date("2026-12-14T17:00:00Z"),
    });
    // Mid-job partial cut sequence GS V 66 0 -> 0x1d 0x56 0x42 0x00
    let hasPartialCut = false;
    for (let i = 0; i < tailorBytes.length - 3; i++) {
      if (
        tailorBytes[i] === 0x1d &&
        tailorBytes[i + 1] === 0x56 &&
        tailorBytes[i + 2] === 0x42 &&
        tailorBytes[i + 3] === 0x00
      ) {
        hasPartialCut = true;
        break;
      }
    }
    expect(hasPartialCut).toBe(true);
    const slipText = new TextDecoder().decode(tailorBytes);
    expect(slipText).toContain("MASTER TAILOR WORKSHOP SLIP");
    expect(slipText).toContain("CUSTOMER ALTERATION CLAIM TOKEN");
  });

  it("compiles TSPL 75x50 hang-tag, 50x25 sticker, and ZPL label commands", () => {
    const specs = {
      brandName: "Amburax",
      productName: 'Indigo "Slim" Jeans',
      sku: "JNS-32",
      barcode: "8909876543210",
      size: "32",
      colour: "Indigo",
      mrpMinor: 249900,
    };

    const hangTag = new TextDecoder().decode(buildTspl75x50HangTag(specs, 2));
    expect(hangTag).toContain("SIZE 75 mm, 50 mm");
    expect(hangTag).toContain("PRINT 2, 1");
    expect(hangTag).toContain("8909876543210");

    const sticker = new TextDecoder().decode(buildTspl50x25Sticker(specs, 1));
    expect(sticker).toContain("SIZE 50 mm, 25 mm");

    const zpl = new TextDecoder().decode(buildZpl75x50HangTag(specs, 3));
    expect(zpl).toContain("^XA");
    expect(zpl).toContain("^PQ3");
    expect(zpl).toContain("^XZ");
  });
});

describe("Sales Drafts, Returns & Exchange Registers Queries", () => {
  it("classifies ACTIVE, EXPIRED, RESUMED held bills and pairs exchange reconciliation cleanly", async () => {
    const now = Date.now();
    const mockDb = {
      heldBill: {
        count: vi.fn(async () => 2),
        findMany: vi.fn(async () => [
          {
            id: "hb-active",
            createdAt: new Date(now - 60_000),
            expiresAt: new Date(now + 3_600_000),
            version: 1,
            heldByUserId: "u-1",
            posSessionId: null,
            resumedAt: null,
            discardedAt: null,
            heldByUser: { id: "u-1", name: "Rohan" },
            resumedByUser: null,
            discardedByUser: null,
            items: [
              {
                id: "hbi-1",
                variantId: "v-1",
                quantity: 2,
                variant: {
                  id: "v-1",
                  sku: "SH-M",
                  size: "M",
                  colour: "White",
                  priceMinor: 100000,
                  mrpMinor: 120000,
                  taxRateBp: 500,
                  taxRateMode: "APPAREL_SLAB",
                  taxTreatment: "TAXABLE",
                  product: { name: "Oxford Shirt", imageUrl: null },
                },
              },
            ],
          },
          {
            id: "hb-expired",
            createdAt: new Date(now - 7_200_000),
            expiresAt: new Date(now - 3_600_000),
            version: 1,
            heldByUserId: "u-1",
            posSessionId: null,
            resumedAt: null,
            discardedAt: null,
            heldByUser: { id: "u-1", name: "Rohan" },
            resumedByUser: null,
            discardedByUser: null,
            items: [],
          },
        ]),
      },
      saleReturn: {
        count: vi.fn(async () => 1),
        findMany: vi.fn(async () => [
          {
            id: "ret-1",
            originalSaleId: "sale-1",
            amburaxExchangeId: "EXC-100",
            status: "COMPLETED",
            totalRefundMinor: 100000,
            reason: "Size change",
            erpSyncStatus: "PENDING",
            erpInvoiceId: null,
            createdAt: new Date(now),
            originalSale: { billNumber: "SA-000010", store: { name: "Pune Store" } },
            _count: { items: 1 },
            payments: [{ method: "CASH", amountMinor: 0, reference: null }],
          },
        ]),
      },
      sale: {
        findMany: vi.fn(async () => [
          {
            id: "sale-2",
            billNumber: "SA-000011",
            totalMinor: 150000,
            erpSyncStatus: "PENDING",
            payments: [
              { method: "UPI", amountMinor: 100000, reference: "EXCHANGE_CREDIT:EXC-100" },
              { method: "UPI", amountMinor: 50000, reference: "UPI-REF-9" },
            ],
            _count: { items: 1 },
          },
        ]),
      },
    };

    vi.doMock("@/server/db", () => ({ db: mockDb }));
    const { getDraftsList } = await import("@/server/sales/heldBillQueries");
    const { getReturnsList } = await import("@/server/sales/returnQueries");
    const { getExchangesList } = await import("@/server/sales/exchangeQueries");

    const drafts = await getDraftsList({ tenantId: "t1", storeId: "s1", status: "ALL" });
    expect(drafts.items[0]?.status).toBe("ACTIVE");
    expect(drafts.items[0]?.estimatedTotalMinor).toBe(200000);
    expect(drafts.items[1]?.status).toBe("EXPIRED");

    const returns = await getReturnsList({ tenantId: "t1", storeId: "s1" });
    expect(returns.items).toHaveLength(1);
    expect(returns.items[0]?.originalBillNumber).toBe("SA-000010");

    const exchanges = await getExchangesList({ tenantId: "t1", storeId: "s1" });
    expect(exchanges.items).toHaveLength(1);
    expect(exchanges.items[0]?.settlementType).toBe("UPCHARGE");
    expect(exchanges.items[0]?.differenceMinor).toBe(50000);
    expect(exchanges.items[0]?.tenderMethod).toBe("UPI");
    vi.doUnmock("@/server/db");
  });
});
