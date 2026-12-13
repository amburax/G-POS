import { db } from "@/server/db";

export interface ExchangeDetailItem {
  id: string;
  name: string;
  sku: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  taxRateBp?: number;
  taxMinor?: number;
  lineDiscountMinor?: number;
}

export interface ExchangePaymentDetail {
  method: string;
  amountMinor: number;
  status: string;
  reference: string | null;
  confirmedAt: Date | null;
}

export interface ExchangeDetail {
  amburaxExchangeId: string;
  createdAt: Date;
  status: string;
  reason: string | null;
  storeId: string;
  storeName: string;
  cashierName: string | null;
  originalSale: {
    id: string;
    billNumber: string;
    completedAt: Date;
    totalMinor: number;
  };
  saleReturn: {
    id: string;
    status: string;
    totalRefundMinor: number;
    createdAt: Date;
    erpSyncStatus: string;
    erpInvoiceId: string | null;
    items: ExchangeDetailItem[];
    refundPayments: ExchangePaymentDetail[];
  };
  replacementSale: {
    id: string;
    billNumber: string;
    status: string;
    subtotalMinor: number;
    discountMinor: number;
    taxMinor: number;
    totalMinor: number;
    paidMinor: number;
    completedAt: Date;
    erpSyncStatus: string;
    erpInvoiceId: string | null;
    items: ExchangeDetailItem[];
    payments: ExchangePaymentDetail[];
  };
  reconciliation: {
    returnedCreditMinor: number;
    replacementTotalMinor: number;
    differenceMinor: number;
    settlementType: "EVEN" | "UPCHARGE" | "REFUND";
    collectedMinor: number;
    refundedMinor: number;
    exchangeCreditAppliedMinor: number;
    tenderMethod: string | null;
    tenderReference: string | null;
  };
  sync: {
    returnSyncStatus: string;
    returnInvoiceId: string | null;
    replacementSyncStatus: string;
    replacementInvoiceId: string | null;
    isFullySynced: boolean;
  };
}

export async function getExchangeDetail(params: {
  tenantId: string;
  storeId?: string;
  originalSaleId: string;
  exchangeId: string;
}): Promise<ExchangeDetail | null> {
  const { tenantId, storeId, originalSaleId, exchangeId } = params;

  const saleReturn = await db.saleReturn.findFirst({
    where: {
      amburaxExchangeId: exchangeId,
      tenantId,
      originalSaleId,
      ...(storeId ? { storeId } : {}),
    },
    select: {
      id: true,
      status: true,
      totalRefundMinor: true,
      reason: true,
      createdAt: true,
      erpSyncStatus: true,
      erpInvoiceId: true,
      storeId: true,
      originalSale: {
        select: {
          id: true,
          billNumber: true,
          completedAt: true,
          totalMinor: true,
          store: { select: { name: true } },
        },
      },
      items: {
        select: {
          id: true,
          quantity: true,
          refundMinor: true,
          originalSaleItem: {
            select: {
              nameSnapshot: true,
              skuSnapshot: true,
              unitPriceMinor: true,
              lineTotalMinor: true,
            },
          },
        },
      },
      payments: {
        select: {
          method: true,
          amountMinor: true,
          status: true,
          reference: true,
          confirmedAt: true,
        },
      },
    },
  });

  if (!saleReturn) return null;

  const expectedCreditReference = `EXCHANGE_CREDIT:${exchangeId}`;
  const replacementSale = await db.sale.findFirst({
    where: {
      tenantId,
      ...(storeId ? { storeId } : {}),
      payments: {
        some: { reference: expectedCreditReference },
      },
    },
    select: {
      id: true,
      billNumber: true,
      status: true,
      subtotalMinor: true,
      discountMinor: true,
      taxMinor: true,
      totalMinor: true,
      paidMinor: true,
      completedAt: true,
      erpSyncStatus: true,
      erpInvoiceId: true,
      cashier: { select: { name: true } },
      items: {
        select: {
          id: true,
          nameSnapshot: true,
          skuSnapshot: true,
          quantity: true,
          unitPriceMinor: true,
          taxRateBp: true,
          taxMinor: true,
          lineDiscountMinor: true,
          lineTotalMinor: true,
        },
      },
      payments: {
        select: {
          method: true,
          amountMinor: true,
          status: true,
          reference: true,
          confirmedAt: true,
        },
      },
    },
  });

  if (!replacementSale) return null;

  const returnItems: ExchangeDetailItem[] = saleReturn.items.map((item) => ({
    id: item.id,
    name: item.originalSaleItem.nameSnapshot,
    sku: item.originalSaleItem.skuSnapshot,
    quantity: item.quantity,
    unitPriceMinor: item.originalSaleItem.unitPriceMinor,
    lineTotalMinor: item.refundMinor,
  }));

  const replacementItems: ExchangeDetailItem[] = replacementSale.items.map((item) => ({
    id: item.id,
    name: item.nameSnapshot,
    sku: item.skuSnapshot,
    quantity: item.quantity,
    unitPriceMinor: item.unitPriceMinor,
    taxRateBp: item.taxRateBp,
    taxMinor: item.taxMinor,
    lineDiscountMinor: item.lineDiscountMinor,
    lineTotalMinor: item.lineTotalMinor,
  }));

  const returnedCreditMinor = saleReturn.totalRefundMinor;
  const replacementTotalMinor = replacementSale.totalMinor;
  const differenceMinor = replacementTotalMinor - returnedCreditMinor;

  let settlementType: "EVEN" | "UPCHARGE" | "REFUND" = "EVEN";
  if (differenceMinor > 0) settlementType = "UPCHARGE";
  else if (differenceMinor < 0) settlementType = "REFUND";

  const creditPayment = replacementSale.payments.find((p) => p.reference === expectedCreditReference);
  const exchangeCreditAppliedMinor = creditPayment?.amountMinor ?? 0;

  const customerDiffPayment = replacementSale.payments.find(
    (p) => p.reference !== expectedCreditReference,
  );
  const collectedMinor = customerDiffPayment?.amountMinor ?? 0;

  const returnRefundPayment = saleReturn.payments[0];
  const refundedMinor = returnRefundPayment?.amountMinor ?? 0;

  const tenderMethod =
    settlementType === "UPCHARGE"
      ? (customerDiffPayment?.method ?? null)
      : settlementType === "REFUND"
        ? (returnRefundPayment?.method ?? null)
        : null;

  const tenderReference =
    settlementType === "UPCHARGE"
      ? (customerDiffPayment?.reference ?? null)
      : settlementType === "REFUND"
        ? (returnRefundPayment?.reference ?? null)
        : null;

  const returnSyncStatus = saleReturn.erpSyncStatus;
  const replacementSyncStatus = replacementSale.erpSyncStatus;
  const isFullySynced = returnSyncStatus === "SYNCED" && replacementSyncStatus === "SYNCED";

  return {
    amburaxExchangeId: exchangeId,
    createdAt: saleReturn.createdAt,
    status:
      saleReturn.status === "COMPLETED" && replacementSale.status === "COMPLETED"
        ? "COMPLETED"
        : "PARTIAL",
    reason: saleReturn.reason,
    storeId: saleReturn.storeId,
    storeName: saleReturn.originalSale.store.name,
    cashierName: replacementSale.cashier?.name ?? null,
    originalSale: {
      id: saleReturn.originalSale.id,
      billNumber: saleReturn.originalSale.billNumber,
      completedAt: saleReturn.originalSale.completedAt,
      totalMinor: saleReturn.originalSale.totalMinor,
    },
    saleReturn: {
      id: saleReturn.id,
      status: saleReturn.status,
      totalRefundMinor: saleReturn.totalRefundMinor,
      createdAt: saleReturn.createdAt,
      erpSyncStatus: returnSyncStatus,
      erpInvoiceId: saleReturn.erpInvoiceId,
      items: returnItems,
      refundPayments: saleReturn.payments.map((p) => ({
        method: p.method,
        amountMinor: p.amountMinor,
        status: p.status,
        reference: p.reference,
        confirmedAt: p.confirmedAt,
      })),
    },
    replacementSale: {
      id: replacementSale.id,
      billNumber: replacementSale.billNumber,
      status: replacementSale.status,
      subtotalMinor: replacementSale.subtotalMinor,
      discountMinor: replacementSale.discountMinor,
      taxMinor: replacementSale.taxMinor,
      totalMinor: replacementSale.totalMinor,
      paidMinor: replacementSale.paidMinor,
      completedAt: replacementSale.completedAt,
      erpSyncStatus: replacementSyncStatus,
      erpInvoiceId: replacementSale.erpInvoiceId,
      items: replacementItems,
      payments: replacementSale.payments.map((p) => ({
        method: p.method,
        amountMinor: p.amountMinor,
        status: p.status,
        reference: p.reference,
        confirmedAt: p.confirmedAt,
      })),
    },
    reconciliation: {
      returnedCreditMinor,
      replacementTotalMinor,
      differenceMinor,
      settlementType,
      collectedMinor,
      refundedMinor,
      exchangeCreditAppliedMinor,
      tenderMethod,
      tenderReference,
    },
    sync: {
      returnSyncStatus,
      returnInvoiceId: saleReturn.erpInvoiceId,
      replacementSyncStatus,
      replacementInvoiceId: replacementSale.erpInvoiceId,
      isFullySynced,
    },
  };
}

export interface ExchangeListItem {
  amburaxExchangeId: string;
  originalSaleId: string;
  originalBillNumber: string;
  replacementSaleId: string | null;
  replacementBillNumber: string | null;
  createdAt: Date;
  storeName: string;
  returnedItemsCount: number;
  replacementItemsCount: number;
  returnedCreditMinor: number;
  replacementTotalMinor: number;
  differenceMinor: number;
  settlementType: "EVEN" | "UPCHARGE" | "REFUND";
  tenderMethod: string | null;
  tenderReference: string | null;
  returnSyncStatus: string;
  replacementSyncStatus: string | null;
  isFullySynced: boolean;
  reason: string | null;
}

export interface ExchangesListResult {
  items: ExchangeListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export async function getExchangesList(params: {
  tenantId: string;
  storeId?: string;
  page?: number;
  pageSize?: number;
}): Promise<ExchangesListResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 25));
  const skip = (page - 1) * pageSize;

  const where = {
    tenantId: params.tenantId,
    amburaxExchangeId: { not: null },
    ...(params.storeId ? { storeId: params.storeId } : {}),
  };

  const [total, returns] = await Promise.all([
    db.saleReturn.count({ where }),
    db.saleReturn.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: pageSize,
      select: {
        id: true,
        originalSaleId: true,
        amburaxExchangeId: true,
        status: true,
        totalRefundMinor: true,
        reason: true,
        erpSyncStatus: true,
        erpInvoiceId: true,
        createdAt: true,
        originalSale: {
          select: {
            billNumber: true,
            store: { select: { name: true } },
          },
        },
        _count: { select: { items: true } },
        payments: {
          select: { method: true, amountMinor: true, reference: true },
        },
      },
    }),
  ]);

  if (returns.length === 0) {
    return { items: [], total, page, pageSize };
  }

  const exchangeIds = returns
    .map((r) => r.amburaxExchangeId)
    .filter((id): id is string => Boolean(id));
  const creditReferences = exchangeIds.map((id) => `EXCHANGE_CREDIT:${id}`);

  const replacementSales = await db.sale.findMany({
    where: {
      tenantId: params.tenantId,
      ...(params.storeId ? { storeId: params.storeId } : {}),
      payments: {
        some: { reference: { in: creditReferences } },
      },
    },
    select: {
      id: true,
      billNumber: true,
      totalMinor: true,
      erpSyncStatus: true,
      payments: {
        select: { method: true, amountMinor: true, reference: true },
      },
      _count: { select: { items: true } },
    },
  });

  const replacementMap = new Map<string, (typeof replacementSales)[number]>();
  for (const sale of replacementSales) {
    for (const payment of sale.payments) {
      if (payment.reference && payment.reference.startsWith("EXCHANGE_CREDIT:")) {
        const exchId = payment.reference.slice("EXCHANGE_CREDIT:".length);
        replacementMap.set(exchId, sale);
        break;
      }
    }
  }

  const items: ExchangeListItem[] = returns.map((r) => {
    const exchId = r.amburaxExchangeId!;
    const repSale = replacementMap.get(exchId);

    const returnedCreditMinor = r.totalRefundMinor;
    const replacementTotalMinor = repSale?.totalMinor ?? 0;
    const differenceMinor = repSale ? replacementTotalMinor - returnedCreditMinor : -returnedCreditMinor;

    let settlementType: "EVEN" | "UPCHARGE" | "REFUND" = "EVEN";
    if (differenceMinor > 0) settlementType = "UPCHARGE";
    else if (differenceMinor < 0) settlementType = "REFUND";

    let tenderMethod: string | null = null;
    let tenderReference: string | null = null;

    if (settlementType === "UPCHARGE" && repSale) {
      const customerDiffPayment = repSale.payments.find(
        (p) => p.reference !== `EXCHANGE_CREDIT:${exchId}`,
      );
      tenderMethod = customerDiffPayment?.method ?? null;
      tenderReference = customerDiffPayment?.reference ?? null;
    } else if (settlementType === "REFUND") {
      const returnRefundPayment = r.payments[0];
      tenderMethod = returnRefundPayment?.method ?? null;
      tenderReference = returnRefundPayment?.reference ?? null;
    }

    const returnSyncStatus = r.erpSyncStatus;
    const replacementSyncStatus = repSale?.erpSyncStatus ?? null;
    const isFullySynced = returnSyncStatus === "SYNCED" && replacementSyncStatus === "SYNCED";

    return {
      amburaxExchangeId: exchId,
      originalSaleId: r.originalSaleId,
      originalBillNumber: r.originalSale.billNumber,
      replacementSaleId: repSale?.id ?? null,
      replacementBillNumber: repSale?.billNumber ?? null,
      createdAt: r.createdAt,
      storeName: r.originalSale.store.name,
      returnedItemsCount: r._count.items,
      replacementItemsCount: repSale?._count.items ?? 0,
      returnedCreditMinor,
      replacementTotalMinor,
      differenceMinor,
      settlementType,
      tenderMethod,
      tenderReference,
      returnSyncStatus,
      replacementSyncStatus,
      isFullySynced,
      reason: r.reason,
    };
  });

  return { items, total, page, pageSize };
}
