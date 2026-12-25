import { describe, expect, it, beforeEach, afterAll } from "vitest";
import { randomUUID } from "crypto";
import { db, resetDatabase, seedTwoTenants, seedCommerce, IDS, COMMERCE_IDS } from "./db";
import { openTestTill } from "./till";
import { createReturn, type CreateReturnInput } from "@/server/sales/returnService";
import { getCustomerDue } from "@/server/sales/customers";
import { getKhataBook } from "@/server/khata/khataBook";
import { getBillUdhar } from "@/server/khata/billUdhar";

/**
 * FIN-KHATA-RET-01 and D-10 (Owner, 2026-12-24): when a customer returns part of an udhar bill,
 * the return comes off the udhar first, and cash is refunded only above what is still owed.
 * A bill on the receivable ledger gets a CREDIT_SALE_RETURN entry for the udhar part.
 */

const T = IDS.tenantA;
const A = COMMERCE_IDS.customerA;
const COMPANY = "co-return-udhar-1";
const OWNER: CreateReturnInput["actor"] = { userId: IDS.ownerA, tenantRole: "OWNER", membershipRole: null };
let seq = 0;
const key = (p: string) => `${p}-${++seq}-${Date.now()}`;
let tillId = "";

/** A two-unit bill of the fixture shirt at 500 each, persisted directly (on-account checkout is gated). */
async function bill(opts: { paidMinor: number; ledger: boolean }) {
  const onAccount = 1000 - opts.paidMinor;
  const sale = await db.sale.create({
    data: {
      tenantId: T,
      storeId: IDS.storeA,
      companyId: COMPANY,
      currencySnapshot: "INR",
      billNumber: key("UD"),
      cashierUserId: IDS.ownerA,
      customerId: A,
      subtotalMinor: 1000,
      taxMinor: 0,
      totalMinor: 1000,
      paidMinor: opts.paidMinor,
      initialOnAccountMinor: onAccount,
      idempotencyKey: key("sale"),
      dueDateSnapshot: new Date(Date.now() + 14 * 86_400_000),
      effectiveTermsDaysSnapshot: 15,
      items: {
        create: [{
          variantId: COMMERCE_IDS.variantA1,
          skuSnapshot: "UD-1",
          nameSnapshot: "A Shirt",
          quantity: 2,
          unitPriceMinor: 500,
          taxRateBp: 0,
          taxMinor: 0,
          lineTotalMinor: 1000,
        }],
      },
      ...(opts.paidMinor > 0 ? { payments: { create: [{ method: "CASH" as const, amountMinor: opts.paidMinor }] } } : {}),
    },
    include: { items: true },
  });
  if (opts.ledger && onAccount > 0) {
    const scope = { tenantId: T, companyId: COMPANY, customerId: A, currency: "INR" };
    const account =
      (await db.customerCreditAccount.findFirst({ where: scope })) ??
      (await db.customerCreditAccount.create({ data: scope }));
    await db.khataReceivableEntry.create({
      data: {
        tenantId: T, companyId: COMPANY, customerId: A, creditAccountId: account.id, currency: "INR",
        entryType: "DEBIT_CREDIT_SALE", amountMinor: onAccount, saleId: sale.id,
        actorUserId: IDS.ownerA, idempotencyKey: key("debit"),
      },
    });
  }
  return { saleId: sale.id, itemId: sale.items[0]!.id };
}

function ret(b: { saleId: string; itemId: string }, quantity: number, refundPayments: CreateReturnInput["refundPayments"], idempotencyKey = randomUUID()) {
  return createReturn({
    tenantId: T,
    storeId: IDS.storeA,
    actor: OWNER,
    posSessionId: refundPayments.some((p) => p.method === "CASH") ? tillId : null,
    originalSaleId: b.saleId,
    idempotencyKey,
    items: [{ originalSaleItemId: b.itemId, quantity }],
    refundPayments,
  });
}

const returnCredits = (saleId: string) =>
  db.khataReceivableEntry.findMany({ where: { tenantId: T, saleId, entryType: "CREDIT_SALE_RETURN" } });

beforeEach(async () => {
  seq = 0;
  await resetDatabase();
  await seedTwoTenants();
  await seedCommerce();
  await db.company.create({ data: { id: COMPANY, tenantId: T, name: "Company One", code: "C1", currency: "INR" } });
  await db.store.update({ where: { id: IDS.storeA }, data: { companyId: COMPANY } });
  tillId = await openTestTill({ tenantId: T, storeId: IDS.storeA, cashierUserId: IDS.ownerA, floatMinor: 100_000 });
});

afterAll(async () => {
  await resetDatabase();
});

describe("a return on an udhar bill comes off the udhar first (D-10)", () => {
  it("a bill on the ledger: a return within what is owed posts a ledger credit and refunds nothing", async () => {
    const b = await bill({ paidMinor: 0, ledger: true });
    const result = await ret(b, 1, []);

    expect(result.duplicate).toBe(false);
    expect(result.khataCreditMinor).toBe(500);
    expect(result.saleReturn.payments).toHaveLength(0);
    const credits = await returnCredits(b.saleId);
    expect(credits).toHaveLength(1);
    expect(credits[0]).toMatchObject({ amountMinor: 500, saleReturnId: result.saleReturn.id, companyId: COMPANY, customerId: A });

    expect((await getBillUdhar(db, T, b.saleId)).owedMinor).toBe(500);
    expect(await getCustomerDue({ tenantId: T, customerId: A })).toBe(500);
    expect((await getKhataBook({ tenantId: T, companyId: COMPANY, currency: "INR" })).totalDueMinor).toBe(500);
  });

  it("a return worth more than is owed: the udhar is cleared and only the rest is refunded", async () => {
    const b = await bill({ paidMinor: 400, ledger: true });

    await expect(ret(b, 2, [{ method: "CASH", amountMinor: 500 }])).rejects.toMatchObject({
      code: "KHATA_FIRST",
      message: expect.stringContaining("comes off the udhar first"),
    });
    expect(await returnCredits(b.saleId)).toHaveLength(0);

    const result = await ret(b, 2, [{ method: "CASH", amountMinor: 400 }]);
    expect(result.khataCreditMinor).toBe(600);
    expect(result.saleReturn.payments.map((p) => p.amountMinor)).toEqual([400]);
    expect((await returnCredits(b.saleId))[0]!.amountMinor).toBe(600);
    expect(await getCustomerDue({ tenantId: T, customerId: A })).toBe(0);
  });

  it("a replayed return writes no second ledger credit", async () => {
    const b = await bill({ paidMinor: 0, ledger: true });
    const k = randomUUID();
    const first = await ret(b, 1, [], k);
    const again = await ret(b, 1, [], k);

    expect(again.duplicate).toBe(true);
    expect(again.saleReturn.id).toBe(first.saleReturn.id);
    expect(again.khataCreditMinor).toBe(500);
    expect(await returnCredits(b.saleId)).toHaveLength(1);
    expect(await getCustomerDue({ tenantId: T, customerId: A })).toBe(500);
  });

  it("a bill not on the ledger: the due drops by the return and no ledger row is invented", async () => {
    const b = await bill({ paidMinor: 0, ledger: false });
    await expect(ret(b, 1, [{ method: "UPI", amountMinor: 500, reference: "upi-1" }])).rejects.toMatchObject({ code: "KHATA_FIRST" });

    const result = await ret(b, 1, []);
    expect(result.khataCreditMinor).toBe(500);
    expect(await returnCredits(b.saleId)).toHaveLength(0);
    expect((await getBillUdhar(db, T, b.saleId)).owedMinor).toBe(500);
    expect(await getCustomerDue({ tenantId: T, customerId: A })).toBe(500);
  });

  it("a fully paid bill refunds as before, and still needs a refund method", async () => {
    const b = await bill({ paidMinor: 1000, ledger: false });
    await expect(ret(b, 1, [])).rejects.toThrow("Provide at least one refund method.");

    const result = await ret(b, 1, [{ method: "CASH", amountMinor: 500 }]);
    expect(result.khataCreditMinor).toBe(0);
    expect(result.saleReturn.payments.map((p) => p.amountMinor)).toEqual([500]);
    expect(await returnCredits(b.saleId)).toHaveLength(0);
  });

  it("an older return that was paid back in cash does not also come off the due", async () => {
    // Before D-10 a cash refund on an udhar bill left the udhar as it was. Such a return must not
    // be taken off the due a second time.
    const b = await bill({ paidMinor: 400, ledger: false });
    await db.saleReturn.create({
      data: {
        tenantId: T, storeId: IDS.storeA, originalSaleId: b.saleId, totalRefundMinor: 400,
        idempotencyKey: key("old-return"), processedByUserId: IDS.ownerA,
        payments: { create: [{ method: "CASH", amountMinor: 400, status: "CONFIRMED" }] },
      },
    });
    expect((await getBillUdhar(db, T, b.saleId)).owedMinor).toBe(600);
    expect(await getCustomerDue({ tenantId: T, customerId: A })).toBe(600);
  });
});
