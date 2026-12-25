import type { Prisma } from "@prisma/client";

type RawClient = { $queryRaw: Prisma.TransactionClient["$queryRaw"] };

export interface BillUdharScope {
  companyId: string;
  customerId: string;
  creditAccountId: string;
  currency: string;
}

export interface BillUdhar {
  /** What the customer still owes on this one bill, in paise. Never negative. */
  owedMinor: number;
  /**
   * The receivable ledger scope of the bill's credit-sale entry, when the bill is on the ledger.
   * A return on such a bill is written back to the ledger as a CREDIT_SALE_RETURN in this scope.
   */
  ledgerScope: BillUdharScope | null;
}

/**
 * What is still owed on one bill. D-10 (Owner, 2026-12-24): a return on an udhar bill comes off
 * the udhar first, and cash is refunded only above what is still owed. This is the "still owed".
 *
 * - A bill on the receivable ledger owes its ledger balance: debits less credits for that sale.
 * - A bill not on the ledger owes its initial credit less payment allocations, advance
 *   allocations, and the part of each completed return that was not paid back as a refund.
 *
 * The same rule as `computeDues` in sales/customers.ts, so the return screen, the till and the
 * khata book agree on one figure. Run it inside the return's transaction, after the sale row is
 * locked, when the answer decides money.
 */
export async function getBillUdhar(client: RawClient, tenantId: string, saleId: string): Promise<BillUdhar> {
  const ledger = await client.$queryRaw<
    { entries: bigint | number; balance: bigint | number | null; companyId: string | null; customerId: string | null; creditAccountId: string | null; currency: string | null }[]
  >`
    SELECT COUNT(*) AS "entries",
           SUM(CASE WHEN e."entryType" IN ('DEBIT_CREDIT_SALE', 'DEBIT_REVERSAL') THEN e."amountMinor" ELSE -e."amountMinor" END) AS "balance",
           d."companyId", d."customerId", d."creditAccountId", d."currency"
      FROM "khata_receivable_entries" e
      LEFT JOIN LATERAL (
        SELECT "companyId", "customerId", "creditAccountId", "currency"
          FROM "khata_receivable_entries"
         WHERE "tenantId" = ${tenantId} AND "saleId" = ${saleId} AND "entryType" = 'DEBIT_CREDIT_SALE'
         ORDER BY "createdAt"
         LIMIT 1
      ) d ON TRUE
     WHERE e."tenantId" = ${tenantId} AND e."saleId" = ${saleId}
     GROUP BY d."companyId", d."customerId", d."creditAccountId", d."currency"
  `;

  const row = ledger[0];
  if (row && Number(row.entries) > 0) {
    const scope =
      row.companyId && row.customerId && row.creditAccountId && row.currency
        ? { companyId: row.companyId, customerId: row.customerId, creditAccountId: row.creditAccountId, currency: row.currency }
        : null;
    return { owedMinor: Math.max(0, Number(row.balance ?? 0)), ledgerScope: scope };
  }

  const fallback = await client.$queryRaw<{ owed: bigint | number | null }[]>`
    SELECT GREATEST(0,
             (CASE WHEN s."initialOnAccountMinor" > 0 THEN s."initialOnAccountMinor"
                   ELSE GREATEST(0, s."totalMinor" - s."paidMinor") END)
           - COALESCE((SELECT SUM(pa."amountMinor") FROM "khata_payment_allocations" pa
                        WHERE pa."tenantId" = s."tenantId" AND pa."saleId" = s."id"), 0)
           - COALESCE((SELECT SUM(aa."amountMinor") FROM "khata_advance_allocations" aa
                        WHERE aa."tenantId" = s."tenantId" AND aa."saleId" = s."id"), 0)
           - COALESCE((SELECT SUM(GREATEST(0, sr."totalRefundMinor" - COALESCE((
                                SELECT SUM(p."amountMinor") FROM "sale_return_payments" p
                                 WHERE p."saleReturnId" = sr."id" AND p."status" <> 'FAILED'), 0)))
                         FROM "sale_returns" sr
                        WHERE sr."tenantId" = s."tenantId" AND sr."originalSaleId" = s."id" AND sr."status" = 'COMPLETED'), 0)
           ) AS "owed"
      FROM "sales" s
     WHERE s."tenantId" = ${tenantId} AND s."id" = ${saleId}
  `;
  return { owedMinor: Math.max(0, Number(fallback[0]?.owed ?? 0)), ledgerScope: null };
}
