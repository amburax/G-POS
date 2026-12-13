import { db } from "@/server/db";

export interface DraftItemDetail {
  id: string;
  variantId: string;
  productName: string;
  imageUrl: string | null;
  sku: string;
  size: string | null;
  colour: string | null;
  priceMinor: number;
  mrpMinor: number | null;
  taxRateBp: number;
  taxRateMode: "FIXED" | "APPAREL_SLAB";
  taxTreatment: string;
  quantity: number;
  lineTotalMinor: number;
}

export interface DraftsListItem {
  id: string;
  createdAt: Date;
  expiresAt: Date;
  version: number;
  heldByUserId: string;
  heldByUserName: string;
  posSessionId: string | null;
  status: "ACTIVE" | "EXPIRED" | "RESUMED" | "DISCARDED";
  resumedAt: Date | null;
  resumedByUserName: string | null;
  discardedAt: Date | null;
  discardedByUserName: string | null;
  itemCount: number;
  totalUnits: number;
  estimatedTotalMinor: number;
  timeRemainingFormatted: string;
  items: DraftItemDetail[];
}

export interface DraftsListResult {
  items: DraftsListItem[];
  total: number;
  page: number;
  pageSize: number;
  activeCount: number;
  expiredCount: number;
}

export interface GetDraftsListInput {
  tenantId: string;
  storeId: string;
  page?: number;
  pageSize?: number;
  status?: "ACTIVE" | "EXPIRED" | "ALL";
}

function formatTimeRemaining(expiresAt: Date, now: Date): string {
  const diffMs = expiresAt.getTime() - now.getTime();
  if (diffMs <= 0) {
    const expiredAgoMs = Math.abs(diffMs);
    const expiredHours = Math.floor(expiredAgoMs / (1000 * 60 * 60));
    if (expiredHours < 1) {
      const expiredMins = Math.floor(expiredAgoMs / (1000 * 60));
      return `Expired ${expiredMins}m ago`;
    }
    return `Expired ${expiredHours}h ago`;
  }

  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  if (hours < 1) {
    return `Expires in ${minutes}m`;
  }
  return `Expires in ${hours}h ${minutes}m`;
}

/**
 * Paginated store drafts & held bills register.
 *
 * Scoped strictly by authenticated `tenantId` and `storeId`.
 */
export async function getDraftsList(input: GetDraftsListInput): Promise<DraftsListResult> {
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, input.pageSize ?? 20));
  const skip = (page - 1) * pageSize;
  const now = new Date();

  const baseWhere = {
    tenantId: input.tenantId,
    storeId: input.storeId,
  };

  let filterWhere: Record<string, unknown> = { ...baseWhere };
  const requestedStatus = input.status ?? "ACTIVE";

  if (requestedStatus === "ACTIVE") {
    filterWhere = {
      ...baseWhere,
      resumedAt: null,
      discardedAt: null,
      expiresAt: { gt: now },
    };
  } else if (requestedStatus === "EXPIRED") {
    filterWhere = {
      ...baseWhere,
      resumedAt: null,
      discardedAt: null,
      expiresAt: { lte: now },
    };
  }

  const [total, activeCount, expiredCount, rows] = await Promise.all([
    db.heldBill.count({ where: filterWhere }),
    db.heldBill.count({
      where: {
        ...baseWhere,
        resumedAt: null,
        discardedAt: null,
        expiresAt: { gt: now },
      },
    }),
    db.heldBill.count({
      where: {
        ...baseWhere,
        resumedAt: null,
        discardedAt: null,
        expiresAt: { lte: now },
      },
    }),
    db.heldBill.findMany({
      where: filterWhere,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: pageSize,
      include: {
        heldByUser: { select: { id: true, name: true } },
        resumedByUser: { select: { id: true, name: true } },
        discardedByUser: { select: { id: true, name: true } },
        items: {
          include: {
            variant: {
              select: {
                id: true,
                sku: true,
                size: true,
                colour: true,
                priceMinor: true,
                mrpMinor: true,
                taxRateBp: true,
                taxRateMode: true,
                taxTreatment: true,
                product: {
                  select: {
                    name: true,
                    imageUrl: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  const items: DraftsListItem[] = rows.map((bill) => {
    let status: "ACTIVE" | "EXPIRED" | "RESUMED" | "DISCARDED" = "ACTIVE";
    if (bill.resumedAt) {
      status = "RESUMED";
    } else if (bill.discardedAt) {
      status = "DISCARDED";
    } else if (bill.expiresAt <= now) {
      status = "EXPIRED";
    }

    let totalUnits = 0;
    let estimatedTotalMinor = 0;

    const itemsDetail: DraftItemDetail[] = bill.items.map((item) => {
      const priceMinor = item.variant?.priceMinor ?? 0;
      const lineTotalMinor = item.quantity * priceMinor;
      totalUnits += item.quantity;
      estimatedTotalMinor += lineTotalMinor;

      return {
        id: item.id,
        variantId: item.variantId,
        productName: item.variant?.product?.name ?? "Unknown Item",
        imageUrl: item.variant?.product?.imageUrl ?? null,
        sku: item.variant?.sku ?? "",
        size: item.variant?.size ?? null,
        colour: item.variant?.colour ?? null,
        priceMinor,
        mrpMinor: item.variant?.mrpMinor ?? null,
        taxRateBp: item.variant?.taxRateBp ?? 0,
        taxRateMode: item.variant?.taxRateMode ?? "FIXED",
        taxTreatment: item.variant?.taxTreatment ?? "UNSPECIFIED",
        quantity: item.quantity,
        lineTotalMinor,
      };
    });

    return {
      id: bill.id,
      createdAt: bill.createdAt,
      expiresAt: bill.expiresAt,
      version: bill.version,
      heldByUserId: bill.heldByUserId,
      heldByUserName: bill.heldByUser?.name ?? "Unknown Cashier",
      posSessionId: bill.posSessionId,
      status,
      resumedAt: bill.resumedAt,
      resumedByUserName: bill.resumedByUser?.name ?? null,
      discardedAt: bill.discardedAt,
      discardedByUserName: bill.discardedByUser?.name ?? null,
      itemCount: bill.items.length,
      totalUnits,
      estimatedTotalMinor,
      timeRemainingFormatted: formatTimeRemaining(bill.expiresAt, now),
      items: itemsDetail,
    };
  });

  return {
    items,
    total,
    page,
    pageSize,
    activeCount,
    expiredCount,
  };
}
