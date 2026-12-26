import { db } from "@/server/db";
import {
  requireCompany,
  assertWarehouseCompanyMatch,
  inrPricingPayload,
  assertInrCurrencyGuard,
  retireCancelledTrackingId,
  erpDate,
  erpTime,
} from "@/server/erp/documentSync";
import { ErpClient } from "@/server/erp/client";
import { resolveErpEnvironment, EnvErpCredentialProvider } from "@/server/erp/config";
import type { ErpEnvironment } from "@/server/erp/config";
import { HttpErpTransport } from "@/server/erp/httpTransport";
import { ErpError } from "@/server/erp/errors";
import type { ErpTransport } from "@/server/erp/transport";
import { ErpCustomerAdapter } from "@/server/erp/customerAdapter";
import { buildGstInvoice, defaultGstAccounts, type GstAccounts } from "@/server/erp/gstInvoice";

export class ErpSaleAdapter {
  private client: ErpClient;
  private transport?: ErpTransport;

  constructor(transport?: ErpTransport) {
    this.transport = transport;
    this.client = new ErpClient(
      transport ?? new HttpErpTransport(),
      new EnvErpCredentialProvider(),
      {}
    );
  }

  private async lookupInvoiceBySaleId(
    env: ErpEnvironment,
    tenantId: string,
    saleId: string,
    correlationId: string
  ): Promise<{ name: string; docstatus: number } | null> {
    const filters = JSON.stringify([["amburax_sale_id", "=", saleId]]);
    const fields = JSON.stringify([
      "name",
      "docstatus",
      "currency",
      "price_list_currency",
      "conversion_rate",
      "plc_conversion_rate",
      "amburax_sale_id",
    ]);
    
    const path = `/api/resource/Sales Invoice?filters=${encodeURIComponent(filters)}&fields=${encodeURIComponent(fields)}`;

    const response = await this.client.call(
      env,
      { tenantId, correlationId, causationId: saleId },
      { method: "GET", path }
    );

    const body = response.body as {
      data?: Array<{
        name: string;
        docstatus?: number;
        amburax_sale_id: string;
      } & Record<string, unknown>>;
    };
    const data = body?.data;

    if (!Array.isArray(data) || data.length === 0) {
      return null;
    }

    if (data.length === 1) {
      const doc = data[0]!;
      const docstatus = doc.docstatus ?? 0;
      // If found invoice was cancelled (docstatus === 2), it is not a valid active invoice; return null so a fresh one is created
      if (docstatus === 2) {
        // Cancelled: keep it for the audit trail, but move its id aside first. The id is unique in
        // ERPNext, so a new invoice can only take it once the cancelled one no longer holds it.
        await retireCancelledTrackingId(this.client, env, { tenantId, correlationId, causationId: saleId }, {
          doctype: "Sales Invoice",
          fieldname: "amburax_sale_id",
          docName: doc.name,
          baseId: saleId,
        });
        return null;
      }
      // If found invoice is still a draft (docstatus === 0), validate currency guard before returning/submitting
      if (docstatus === 0) {
        assertInrCurrencyGuard("Sales Invoice", doc.name, doc, correlationId);
      }
      return { name: doc.name, docstatus };
    }

    throw new ErpError({
      kind: "conflict",
      message: `Multiple Sales Invoices found for AMBURAX sale ID: ${saleId}`,
      correlationId,
    });
  }

  /**
   * Cancel the ERPNext invoice of a voided bill (event SaleVoided). Cancelling reverses the
   * invoice's stock (it was posted with update_stock) and its ledger entries; the void's own stock
   * movements are never synced separately, so nothing is reversed twice.
   *
   *   submitted (1) -> cancelled          draft (0) -> id moved to <id>-VOIDED-<n>, never deleted
   *   cancelled (2) or none -> nothing to do (a sale that never reached ERPNext has nothing to undo)
   */
  public async cancelInvoice(tenantId: string, saleId: string, correlationId: string): Promise<void> {
    const sale = await db.sale.findUnique({ where: { id: saleId, tenantId }, select: { id: true, status: true } });
    if (!sale) throw new Error(`Sale ${saleId} not found`);
    if (sale.status !== "VOIDED") {
      throw new ErpError({
        kind: "validation_failed",
        message: `Sale ${saleId} is not voided, so its ERPNext invoice is left as it is.`,
        correlationId,
      });
    }

    const envResult = await resolveErpEnvironment(tenantId);
    if (envResult.status !== "ok") {
      throw new ErpError({ kind: "configuration_error", message: `ERP environment not provisioned for tenant ${tenantId}.`, correlationId });
    }
    const env = envResult.environment;
    const ctx = { tenantId, correlationId, causationId: saleId };

    // Read the tracking id directly, cancelled invoices included: lookupInvoiceBySaleId would move
    // a cancelled invoice's id aside to make room for a new invoice, which a void must never do.
    const filters = encodeURIComponent(JSON.stringify([["amburax_sale_id", "=", saleId]]));
    const fields = encodeURIComponent(JSON.stringify(["name", "docstatus", "remarks"]));
    const found = await this.client.call(env, ctx, { method: "GET", path: `/api/resource/Sales Invoice?filters=${filters}&fields=${fields}` });
    const invoices = (found.body as { data?: Array<{ name: string; docstatus?: number; remarks?: string | null }> })?.data ?? [];

    for (const invoice of invoices) {
      if (invoice.docstatus === 1) {
        try {
          await this.client.call(env, ctx, {
            method: "POST",
            path: "/api/method/frappe.client.cancel",
            body: { doctype: "Sales Invoice", name: invoice.name },
          });
        } catch (err) {
          // ERPNext won't cancel an invoice that a payment is linked to. Retrying can't change that,
          // and the payment is the owner's to unlink: never unlink or cancel it from here.
          const linked = err instanceof ErpError ? /linked with Payment Entry\s+(\S+)/.exec(err.message) : null;
          if (!linked) throw err;
          throw new ErpError({
            kind: "validation_failed",
            message: `Payment ${linked[1]} is linked to Sales Invoice ${invoice.name}; unlink it in ERPNext, then retry.`,
            correlationId,
          });
        }
      } else if ((invoice.docstatus ?? 0) === 0) {
        // Never delete: the integration has no delete right, and must not (it would reach cancelled
        // invoices too). A draft posts nothing, so moving its id aside and noting the void suffices.
        const prefix = `${saleId}-VOIDED-`;
        const usedFilters = encodeURIComponent(JSON.stringify([["amburax_sale_id", "like", `${prefix}%`]]));
        const used = await this.client.call(env, ctx, {
          method: "GET",
          path: `/api/resource/Sales Invoice?filters=${usedFilters}&fields=${encodeURIComponent(JSON.stringify(["amburax_sale_id"]))}&limit_page_length=0`,
        });
        const usedRows = (used.body as { data?: Array<{ amburax_sale_id?: string }> })?.data ?? [];
        const highest = usedRows.reduce((max, row) => {
          const n = Number(String(row.amburax_sale_id ?? "").slice(prefix.length));
          return Number.isInteger(n) && n > max ? n : max;
        }, 0);
        await this.client.call(env, ctx, {
          method: "PUT",
          path: `/api/resource/Sales Invoice/${encodeURIComponent(invoice.name)}`,
          body: {
            amburax_sale_id: `${prefix}${highest + 1}`,
            remarks: invoice.remarks ? `${invoice.remarks}\nVoided in G-POS` : "Voided in G-POS",
          },
        });
      }
    }
  }

  private readonly checkedGstAccounts = new Map<string, GstAccounts>();

  /**
   * The company's output GST accounts. A missing one is a setup problem worth naming, so the sale
   * waits with a clear reason instead of ERPNext's generic refusal. If the integration user may
   * not read accounts, the standard names are used and ERPNext validates them on submit.
   */
  private async gstAccounts(env: ErpEnvironment, tenantId: string, abbr: string, correlationId: string): Promise<GstAccounts> {
    const key = `${tenantId}:${abbr}`;
    const cached = this.checkedGstAccounts.get(key);
    if (cached) return cached;
    const accounts = defaultGstAccounts(abbr);
    for (const name of [accounts.cgst, accounts.sgst, accounts.igst]) {
      try {
        await this.client.call(env, { tenantId, correlationId }, { method: "GET", path: `/api/resource/Account/${encodeURIComponent(name)}` });
      } catch (err) {
        if (err instanceof ErpError && err.kind === "not_found") {
          throw new ErpError({
            kind: "configuration_error",
            message: `ERPNext has no "${name}" account. Add the GST accounts to the company (Chart of Accounts > Duties and Taxes) and the sale will sync.`,
            correlationId,
          });
        }
        if (!(err instanceof ErpError && (err.kind === "authorization_failed" || err.kind === "authentication_failed"))) throw err;
      }
    }
    this.checkedGstAccounts.set(key, accounts);
    return accounts;
  }

  public async syncSale(tenantId: string, saleId: string, correlationId: string): Promise<void> {
    const sale = await db.sale.findUnique({
      where: { id: saleId },
      include: {
        items: true,
        payments: true,
        store: { include: { company: { select: { code: true } } } },
        customer: { select: { gstin: true } },
        tenant: { select: { taxId: true } },
      },
    });

    if (!sale) {
      throw new Error(`Sale ${saleId} not found`);
    }

    if (sale.erpSyncStatus === "SYNCED") {
      // Already synced locally, idempotent success
      return;
    }

    const envResult = await resolveErpEnvironment(tenantId);
    
    if (envResult.status !== "ok") {
      throw new ErpError({
        kind: "configuration_error",
        message: `ERP environment not provisioned for tenant ${tenantId}. Status: ${envResult.status}`,
        correlationId,
      });
    }

    // 1. Initial Lookup
    const existingInvoice = await this.lookupInvoiceBySaleId(
      envResult.environment,
      tenantId,
      sale.id,
      correlationId
    );

    let invoiceId: string;

    if (existingInvoice) {
      invoiceId = existingInvoice.name;
      // If found invoice is still a draft (e.g. from an earlier timeout during submit),
      // ensure it is submitted to finalize ledger and stock moves.
      if (existingInvoice.docstatus === 0) {
        await this.client.call(
          envResult.environment,
          { tenantId, correlationId, causationId: sale.id },
          {
            method: "PUT",
            path: `/api/resource/Sales Invoice/${encodeURIComponent(invoiceId)}`,
            body: { docstatus: 1 },
          }
        );
      }
    } else {
      // 2. Map to ERPNext Sales Invoice. A GST-registered business sends taxable values plus
      // CGST/SGST or IGST rows (see gstInvoice.ts); a business without a GSTIN sends prices as
      // paid, with no tax rows and the bill discount on the grand total, as before.
      const supplierGstin = sale.tenant?.taxId?.trim().toUpperCase() || null;
      let gst: ReturnType<typeof buildGstInvoice> | null = null;
      if (supplierGstin) {
        const abbr = sale.store.company?.code;
        if (!abbr) {
          throw new ErpError({
            kind: "configuration_error",
            message: `Store ${sale.storeId} isn't linked to an ERPNext company, so its GST accounts can't be named.`,
            correlationId,
          });
        }
        const accounts = await this.gstAccounts(envResult.environment, tenantId, abbr, correlationId);
        gst = buildGstInvoice({ lines: sale.items, supplierGstin, customerGstin: sale.customer?.gstin, accounts });
      }
      const items = gst
        ? gst.items
        : sale.items.map((item) => ({
            item_code: item.variantId,
            qty: item.quantity,
            rate: item.unitPriceMinor / 100,
          }));

      const payments = sale.payments.map((p) => {
        let mode = "Cash";
        if (p.method === "UPI") mode = "UPI";
        else if (p.method === "CARD") mode = "Credit Card";
        else if (p.method === "MARKETPLACE") mode = "Wire Transfer"; // Flipkart settles to the bank (D-16)
        return {
          mode_of_payment: mode,
          amount: p.amountMinor / 100,
        };
      }).filter(p => p.amount > 0);

      const company = requireCompany(envResult.environment, correlationId);
      await assertWarehouseCompanyMatch(this.client, envResult.environment, { tenantId, correlationId, causationId: sale.id }, {
        storeId: sale.storeId,
        warehouseId: sale.store.erpnextWarehouseId,
        expectedCompany: company,
      });

      // Resolve ERP Customer name if sale has a customer
      let customerName = "Cash";
      if (sale.customerId) {
        try {
          const custFilter = JSON.stringify([["customer_pos_id", "=", sale.customerId]]);
          const custFields = JSON.stringify(["name"]);
          const custPath = `/api/resource/Customer?filters=${encodeURIComponent(custFilter)}&fields=${encodeURIComponent(custFields)}`;

          const custRes = await this.client.call(
            envResult.environment,
            { tenantId, correlationId, causationId: sale.id },
            { method: "GET", path: custPath }
          );
          const custBody = custRes.body as { data?: Array<{ name: string }> };
          if (Array.isArray(custBody?.data) && custBody.data.length > 0 && custBody.data[0]?.name) {
            customerName = custBody.data[0].name;
          } else {
            // Lazy sync customer if not yet created in ERP
            const custAdapter = new ErpCustomerAdapter(this.transport);
            customerName = await custAdapter.syncCustomer(tenantId, sale.customerId, correlationId);
          }
        } catch (err) {
          // A paid bill can fall back to the walk-in "Cash" customer and lose nothing. A bill
          // with udhar cannot: its outstanding amount would land on "Cash" and vanish from the
          // customer's khata. So it waits and retries until the customer itself is synced.
          if (sale.paidMinor < sale.totalMinor) throw err;
          customerName = "Cash";
        }
      }

      const invoiceDoc = {
        doctype: "Sales Invoice",
        ...inrPricingPayload("selling"),
        company: requireCompany(envResult.environment, correlationId),
        customer: customerName,
        posting_date: erpDate(sale.completedAt),
        posting_time: erpTime(sale.completedAt),
        set_posting_time: 1,
        is_pos: payments.length > 0 ? 1 : 0,
        update_stock: 1,
        // Insert as draft (docstatus: 0), run currency guards on created doc, then submit in separate call.
        // Prevents contaminating ledger entries if ERPNext miscalculates rates or currencies.
        docstatus: 0,
        set_warehouse: sale.store.erpnextWarehouseId, 
        items,
        ...(payments.length > 0 ? { payments } : {}),
        // With GST the lines are already net of the bill discount and the tax rows carry the GST.
        // Without it, a bill discount is ERPNext's invoice-level discount on the grand total.
        // Either way the invoice total equals what the customer paid.
        ...(gst
          ? {
              taxes: gst.taxes,
              company_gstin: supplierGstin,
              ...(sale.customer?.gstin ? { billing_address_gstin: sale.customer.gstin } : {}),
            }
          : sale.discountMinor > 0
            ? { apply_discount_on: "Grand Total", discount_amount: sale.discountMinor / 100 }
            : {}),
        amburax_sale_id: sale.id,
      };

      try {
        const response = await this.client.call(
          envResult.environment,
          { tenantId, correlationId, causationId: sale.id },
          {
            method: "POST",
            path: "/api/resource/Sales Invoice",
            body: invoiceDoc,
            idempotencyKey: sale.id, 
          }
        );

        const body = response.body as { data?: { name?: string } & Record<string, unknown> };
        if (!body?.data?.name) {
          throw new ErpError({
            kind: "malformed_response",
            message: "Sales Invoice creation did not return a document name",
            correlationId,
          });
        }
        assertInrCurrencyGuard("Sales Invoice", body.data.name, body.data, correlationId);
        invoiceId = body.data.name;

        // Submit the validated draft
        await this.client.call(
          envResult.environment,
          { tenantId, correlationId, causationId: sale.id },
          {
            method: "PUT",
            path: `/api/resource/Sales Invoice/${encodeURIComponent(invoiceId)}`,
            body: { docstatus: 1 },
          }
        );
      } catch (err: unknown) {
        // Policy: POS shops run with allow_negative_stock on and every sale moves stock. A stock
        // refusal means the site is misconfigured; it is surfaced and retried, never re-posted
        // without update_stock (which would leave the sale out of the stock ledger for good).
        const errMsg = err instanceof Error ? err.message : String(err);
        if (errMsg.includes("needed in Warehouse") || errMsg.includes("Insufficient Stock") || errMsg.includes("NegativeStockError")) {
          throw err;
        }
        {
          // Fallback lookup to defend against unique constraint races
          const fallbackDoc = await this.lookupInvoiceBySaleId(
            envResult.environment,
            tenantId,
            sale.id,
            correlationId
          );
          if (fallbackDoc) {
            invoiceId = fallbackDoc.name;
            if (fallbackDoc.docstatus === 0) {
              await this.client.call(
                envResult.environment,
                { tenantId, correlationId, causationId: sale.id },
                {
                  method: "PUT",
                  path: `/api/resource/Sales Invoice/${encodeURIComponent(invoiceId)}`,
                  body: { docstatus: 1 },
                }
              );
            }
          } else {
            throw err;
          }
        }
      }
    }

    // Persist success
    await db.sale.update({
      where: { id: saleId },
      data: {
        erpSyncStatus: "SYNCED",
        erpInvoiceId: invoiceId,
      },
    });
  }
}
