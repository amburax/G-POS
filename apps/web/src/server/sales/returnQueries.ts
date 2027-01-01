import { db } from "@/server/db";

/**
 * How much of each line on a bill has already gone back.
 *
 * The till needs this to show what is still returnable, so a manager is not invited to type a
 * quantity the service will refuse. It is a convenience for the screen and nothing more: the
 * authoritative check still happens inside `createReturn`'s serialisable transaction, which
 * re-aggregates the same rows at commit time. Two managers refunding the same shirt at once
 * will still be caught there, not here.
 *
 * Scoped by tenant through the return's own `tenantId`, so one tenant cannot learn the return
 * history of another's bill by guessing a sale id.
 */
export async function getReturnedQuantities(params: {
  tenantId: string;
  saleId: string;
}): Promise<Record<string, number>> {
  const rows = await db.saleReturnItem.groupBy({
    by: ["originalSaleItemId"],
    where: {
      saleReturn: {
        tenantId: params.tenantId,
        originalSaleId: params.saleId,
      },
    },
    _sum: { quantity: true },
  });

  const returned: Record<string, number> = {};
  for (const row of rows) {
    returned[row.originalSaleItemId] = row._sum.quantity ?? 0;
  }
  return returned;
}

export interface ReturnDetail {
  id: string;
  status: string;
  totalRefundMinor: number;
  reason: string | null;
  createdAt: Date;
  erpSyncStatus: string;
  erpInvoiceId: string | null;
  originalSaleId: string;
  originalBillNumber: string;
  amburaxExchangeId: string | null;
  storeName: string;
  storeCode: string;
  storeAddress: string;
  storeGstin: string | null;
  items: {
    id: string;
    /** From the original sale line's snapshot, not the live product. */
    name: string;
    sku: string;
    quantity: number;
    refundMinor: number;
    soldQuantity: number;
    soldLineTotalMinor: number;
  }[];
  payments: {
    method: string;
    amountMinor: number;
    status: string;
    reference: string | null;
    confirmedAt: Date | null;
  }[];
}

/**
 * One recorded return, for its detail screen.
 *
 * Three things are scoped deliberately. The tenant comes from the session, never the request.
 * The return must also belong to the sale named in the route, so a valid id cannot be read
 * through someone else's bill. And both failures return `null` rather than a distinguishable
 * error — following `getSaleDetail`, an unknown id and a foreign id look identical to the
 * caller, so nobody can probe for which returns exist.
 *
 * Item descriptions come from `SaleItem.nameSnapshot` / `skuSnapshot` through the
 * `originalSaleItem` relation. `SaleReturnItem` has no snapshot of its own, and reading the live
 * product instead would silently rewrite history every time a product is renamed — the refund
 * has to keep saying what was actually sold.
 */
export async function getReturnDetail(params: {
  tenantId: string;
  saleId: string;
  returnId: string;
}): Promise<ReturnDetail | null> {
  const saleReturn = await db.saleReturn.findFirst({
    where: {
      id: params.returnId,
      tenantId: params.tenantId,
      originalSaleId: params.saleId,
    },
    select: {
      id: true,
      status: true,
      totalRefundMinor: true,
      reason: true,
      createdAt: true,
      erpSyncStatus: true,
      erpInvoiceId: true,
      originalSaleId: true,
      amburaxExchangeId: true,
      originalSale: {
        select: {
          billNumber: true,
          tenant: { select: { taxId: true } },
          store: {
            select: { name: true, code: true, addressLine: true, city: true, state: true, postalCode: true },
          },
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
              quantity: true,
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

  return {
    id: saleReturn.id,
    status: saleReturn.status,
    totalRefundMinor: saleReturn.totalRefundMinor,
    reason: saleReturn.reason,
    createdAt: saleReturn.createdAt,
    erpSyncStatus: saleReturn.erpSyncStatus,
    erpInvoiceId: saleReturn.erpInvoiceId,
    originalSaleId: saleReturn.originalSaleId,
    originalBillNumber: saleReturn.originalSale.billNumber,
    amburaxExchangeId: saleReturn.amburaxExchangeId,
    storeName: saleReturn.originalSale.store.name,
    storeCode: saleReturn.originalSale.store.code,
    storeAddress: [
      saleReturn.originalSale.store.addressLine,
      saleReturn.originalSale.store.city,
      saleReturn.originalSale.store.state,
      saleReturn.originalSale.store.postalCode,
    ]
      .filter(Boolean)
      .join(", "),
    storeGstin: saleReturn.originalSale.tenant?.taxId ?? null,
    items: saleReturn.items.map((item) => ({
      id: item.id,
      name: item.originalSaleItem.nameSnapshot,
      sku: item.originalSaleItem.skuSnapshot,
      quantity: item.quantity,
      refundMinor: item.refundMinor,
      soldQuantity: item.originalSaleItem.quantity,
      soldLineTotalMinor: item.originalSaleItem.lineTotalMinor,
    })),
    payments: saleReturn.payments.map((payment) => ({
      method: payment.method,
      amountMinor: payment.amountMinor,
      status: payment.status,
      reference: payment.reference,
      confirmedAt: payment.confirmedAt,
    })),
  };
}

export interface ReturnListItem {
  id: string;
  originalSaleId: string;
  originalBillNumber: string;
  storeName: string;
  totalRefundMinor: number;
  status: string;
  erpSyncStatus: string;
  erpInvoiceId: string | null;
  reason: string | null;
  createdAt: Date;
  itemsCount: number;
}

export interface ReturnsListResult {
  items: ReturnListItem[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * Returns register for the store workspace.
 * Scoped strictly by `tenantId` and optionally narrowed by `storeId`.
 */
export async function getReturnsList(params: {
  tenantId: string;
  storeId?: string;
  page?: number;
  pageSize?: number;
}): Promise<ReturnsListResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 50));
  const skip = (page - 1) * pageSize;

  const where = {
    tenantId: params.tenantId,
    ...(params.storeId ? { storeId: params.storeId } : {}),
  };

  const [total, rows] = await Promise.all([
    db.saleReturn.count({ where }),
    db.saleReturn.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: pageSize,
      select: {
        id: true,
        originalSaleId: true,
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
        _count: {
          select: { items: true },
        },
      },
    }),
  ]);

  return {
    items: rows.map((r) => ({
      id: r.id,
      originalSaleId: r.originalSaleId,
      originalBillNumber: r.originalSale.billNumber,
      storeName: r.originalSale.store.name,
      totalRefundMinor: r.totalRefundMinor,
      status: r.status,
      erpSyncStatus: r.erpSyncStatus,
      erpInvoiceId: r.erpInvoiceId,
      reason: r.reason,
      createdAt: r.createdAt,
      itemsCount: r._count.items,
    })),
    total,
    page,
    pageSize,
  };
}
