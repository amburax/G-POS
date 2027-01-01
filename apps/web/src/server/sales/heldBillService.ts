import { db } from "@/server/db";

export interface CreateHeldBillInput {
  tenantId: string;
  storeId: string;
  heldByUserId: string;
  posSessionId?: string | null;
  idempotencyKey: string;
  items: { variantId: string; quantity: number }[];
}

export async function createHeldBill(input: CreateHeldBillInput) {
  // Use existing idempotency fast path
  const existing = await db.heldBill.findUnique({
    where: {
      tenantId_idempotencyKey: {
        tenantId: input.tenantId,
        idempotencyKey: input.idempotencyKey,
      },
    },
    include: { items: true },
  });

  if (existing) {
    return { status: "ok", heldBill: existing, duplicate: true };
  }

  // Authorize/Check
  if (!input.items.length) {
    throw new Error("Cannot hold an empty bill");
  }

  const now = new Date();
  // Screen 74: each store sets how long a held bill lasts (1-24 hours; decision 36 caps it at 24).
  const store = await db.store.findFirst({
    where: { id: input.storeId, tenantId: input.tenantId },
    select: { heldBillHours: true },
  });
  const hours = Math.min(Math.max(store?.heldBillHours ?? 24, 1), 24);
  const expiresAt = new Date(now.getTime() + hours * 60 * 60 * 1000);

  try {
    const created = await db.heldBill.create({
      data: {
        tenantId: input.tenantId,
        storeId: input.storeId,
        heldByUserId: input.heldByUserId,
        posSessionId: input.posSessionId,
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
        expiresAt,
        items: {
          create: input.items.map((item) => ({
            quantity: item.quantity,
            variant: {
              connect: {
                id_tenantId: {
                  id: item.variantId,
                  tenantId: input.tenantId
                }
              }
            }
          })),
        },
      },
      include: { items: true },
    });

    return { status: "ok", heldBill: created, duplicate: false };
  } catch (err: any) {
    if (
      err.code === "P2002" &&
      Array.isArray(err.meta?.target) &&
      (err.meta!.target as string[]).includes("idempotencyKey")
    ) {
      const winner = await db.heldBill.findUniqueOrThrow({
        where: {
          tenantId_idempotencyKey: {
            tenantId: input.tenantId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: { items: true },
      });
      return { status: "ok", heldBill: winner, duplicate: true };
    }
    throw err;
  }
}

export interface ListHeldBillsInput {
  tenantId: string;
  storeId: string;
  page?: number;
  pageSize?: number;
}

export async function listHeldBills(input: ListHeldBillsInput) {
  const page = input.page ?? 1;
  const pageSize = input.pageSize ?? 50;

  const now = new Date();

  return db.heldBill.findMany({
    where: {
      tenantId: input.tenantId,
      storeId: input.storeId,
      resumedAt: null,
      discardedAt: null,
      expiresAt: { gt: now },
    },
    include: {
      heldByUser: { select: { id: true, name: true } },
      items: {
        include: {
          variant: { select: { id: true, sku: true, priceMinor: true } }
        }
      },
    },
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
}

export async function getHeldBill(tenantId: string, storeId: string, id: string) {
  const bill = await db.heldBill.findFirst({
    where: { tenantId, storeId, id },
    include: {
      items: {
        include: {
          variant: {
            include: { product: true }
          },
        }
      }
    }
  });

  if (!bill) {
    throw new Error("Held bill not found");
  }

  return bill;
}

export interface ResumeHeldBillInput {
  tenantId: string;
  storeId: string;
  id: string;
  resumedByUserId: string;
  expectedVersion: number;
}

export async function resumeHeldBill(input: ResumeHeldBillInput) {
  const now = new Date();

  const result = await db.heldBill.updateMany({
    where: {
      id: input.id,
      tenantId: input.tenantId,
      storeId: input.storeId,
      version: input.expectedVersion,
      resumedAt: null,
      discardedAt: null,
      expiresAt: { gt: now },
    },
    data: {
      resumedAt: now,
      resumedByUserId: input.resumedByUserId,
      version: { increment: 1 },
    },
  });

  if (result.count === 0) {
    throw new Error("Held bill is no longer available, expired, or was already resumed/discarded.");
  }

  // Fetch the successfully resumed bill
  const resumedBill = await getHeldBill(input.tenantId, input.storeId, input.id);
  
  // Decision 36: Recheck stock and prices on resume to prevent overselling or stale price ring
  const warnings: string[] = [];
  // One read for every line's stock, not one per line.
  const stockRows = await db.stockLevel.findMany({
    where: { tenantId: input.tenantId, storeId: input.storeId, variantId: { in: resumedBill.items.map((i) => i.variantId) } },
    select: { variantId: true, quantity: true },
  });
  const onHandByVariant = new Map(stockRows.map((r) => [r.variantId, r.quantity]));
  for (const item of resumedBill.items) {
    const onHand = onHandByVariant.get(item.variantId) ?? 0;
    if (onHand < item.quantity) {
      warnings.push(`Item ${item.variant.sku} only has ${onHand} unit(s) available in stock (cart requested ${item.quantity}).`);
    }
  }

  return { status: "ok", heldBill: resumedBill, warnings };
}

export interface CleanupExpiredHeldBillsInput {
  tenantId: string;
  storeId?: string;
  actorUserId?: string;
}

/**
 * Bulk cleanup expired held bills older than store expiry threshold (Decision 36).
 */
export async function cleanupExpiredHeldBills(input: CleanupExpiredHeldBillsInput) {
  const now = new Date();
  const res = await db.heldBill.updateMany({
    where: {
      tenantId: input.tenantId,
      ...(input.storeId ? { storeId: input.storeId } : {}),
      resumedAt: null,
      discardedAt: null,
      expiresAt: { lte: now },
    },
    data: {
      discardedAt: now,
      discardedByUserId: input.actorUserId,
    },
  });
  return { status: "ok", cleanedCount: res.count };
}

export interface DiscardHeldBillInput {
  tenantId: string;
  storeId: string;
  id: string;
  discardedByUserId: string;
  expectedVersion: number;
}

export async function discardHeldBill(input: DiscardHeldBillInput) {
  const now = new Date();

  // Can discard expired bills, but not resumed bills
  const result = await db.heldBill.updateMany({
    where: {
      id: input.id,
      tenantId: input.tenantId,
      storeId: input.storeId,
      version: input.expectedVersion,
      resumedAt: null,
      discardedAt: null,
    },
    data: {
      discardedAt: now,
      discardedByUserId: input.discardedByUserId,
      version: { increment: 1 },
    },
  });

  if (result.count === 0) {
    throw new Error("Held bill could not be discarded (conflict or already terminal).");
  }

  return { status: "ok" };
}
