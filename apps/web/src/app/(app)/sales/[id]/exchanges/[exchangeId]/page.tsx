import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { cookies } from "next/headers";
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  RotateCcw,
} from "lucide-react";
import { env } from "@/lib/env";
import { resolvePosContext } from "@/server/sales/posContext";
import { getExchangeDetail } from "@/server/sales/exchangeQueries";
import { formatMinor } from "@/server/sales/saleTotals";

function methodLabel(method: string): string {
  return method === "UPI" ? "UPI" : method.charAt(0) + method.slice(1).toLowerCase();
}

function Card({
  title,
  children,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-lg border border-border bg-background-card shadow-sm ${className}`}>
      <div className="border-b border-border bg-background-subtle px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-tertiary">
        {title}
      </div>
      {children}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-border/50 px-4 py-2 text-[11px] last:border-0">
      <dt className="text-tertiary">{label}</dt>
      <dd className="text-right font-medium text-primary">{children}</dd>
    </div>
  );
}

function Pill({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: "success" | "warning" | "danger" | "neutral";
}) {
  const tones = {
    success: "border-emerald-200 bg-emerald-100 text-emerald-800",
    warning: "border-amber-200 bg-amber-100 text-amber-800",
    danger: "border-rose-200 bg-rose-100 text-rose-800",
    neutral: "border-gray-200 bg-gray-100 text-gray-800",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium leading-tight ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default async function ExchangeDetailPage({
  params,
}: {
  params: Promise<{ id: string; exchangeId: string }>;
}) {
  const cookieStore = await cookies();
  const resolvedParams = await params;
  const token = cookieStore.get(env.SESSION_COOKIE_NAME)?.value;

  if (!token) return redirect("/auth/login");

  const ctx = await resolvePosContext(token);
  if (ctx.status !== "ok") return redirect("/auth/login");

  const exchange = await getExchangeDetail({
    tenantId: ctx.context.tenantId,
    storeId: ctx.context.storeId,
    originalSaleId: resolvedParams.id,
    exchangeId: resolvedParams.exchangeId,
  });

  if (!exchange) notFound();

  const {
    amburaxExchangeId,
    createdAt,
    status,
    reason,
    storeName,
    cashierName,
    originalSale,
    saleReturn,
    replacementSale,
    reconciliation,
    sync,
  } = exchange;

  const returnSyncTone: "success" | "warning" | "danger" | "neutral" =
    sync.returnSyncStatus === "SYNCED"
      ? "success"
      : sync.returnSyncStatus === "FAILED"
        ? "danger"
        : sync.returnSyncStatus === "PENDING"
          ? "warning"
          : "neutral";

  const replacementSyncTone: "success" | "warning" | "danger" | "neutral" =
    sync.replacementSyncStatus === "SYNCED"
      ? "success"
      : sync.replacementSyncStatus === "FAILED"
        ? "danger"
        : sync.replacementSyncStatus === "PENDING"
          ? "warning"
          : "neutral";

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <Link
              href={`/sales/${originalSale.id}`}
              className="group flex items-center gap-1.5 text-[11px] font-medium text-tertiary transition-colors hover:text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
              Back to Original Bill ({originalSale.billNumber})
            </Link>
          </div>
          <div className="mt-2 flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-primary sm:text-3xl">
              Exchange Reconciliation
            </h1>
            <Pill tone={status === "COMPLETED" ? "success" : "neutral"}>{status}</Pill>
          </div>
          <p className="mt-1 font-mono text-xs text-tertiary">
            Exchange ID: <span className="font-semibold text-primary">{amburaxExchangeId}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/sales/${originalSale.id}/returns/${saleReturn.id}`}
            className="amb-press amb-focus inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background-card px-3 text-[12px] font-medium text-secondary hover:text-primary"
          >
            <RotateCcw className="h-3.5 w-3.5 text-tertiary" />
            View Return Record
          </Link>
          <Link
            href={`/sales/${replacementSale.id}`}
            className="amb-press amb-focus inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background-card px-3 text-[12px] font-medium text-secondary hover:text-primary"
          >
            <Receipt className="h-3.5 w-3.5 text-tertiary" />
            View Replacement Bill
          </Link>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card title="Inbound Return (Credited)">
              <div className="border-b border-border/50 bg-background-subtle/30 p-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1 font-semibold text-rose-700">
                    <ArrowDownLeft className="h-3.5 w-3.5" /> Items Returned
                  </span>
                  <Link
                    href={`/sales/${originalSale.id}/returns/${saleReturn.id}`}
                    className="font-mono text-[10px] text-primary-active hover:underline"
                  >
                    View Voucher
                  </Link>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-background-subtle/20 text-[10px] font-medium uppercase tracking-wider text-tertiary">
                      <th className="px-3 py-2">Item</th>
                      <th className="px-2 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Credited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {saleReturn.items.map((item) => (
                      <tr key={item.id} className="text-primary">
                        <td className="px-3 py-2.5">
                          <p className="font-medium">{item.name}</p>
                          <p className="font-mono text-[10px] text-tertiary">{item.sku}</p>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-secondary">
                          {item.quantity}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums text-primary">
                          {formatMinor(item.lineTotalMinor)}
                        </td>
                      </tr>
                    ))}
                    {saleReturn.items.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-3 py-6 text-center text-tertiary">
                          No items returned.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="border-t border-border bg-background-subtle/50">
                    <tr>
                      <td colSpan={2} className="px-3 py-2 text-[10px] font-semibold uppercase text-tertiary">
                        Total Credited
                      </td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums text-rose-700">
                        {formatMinor(reconciliation.returnedCreditMinor)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Card>

            <Card title="Outbound Replacement (Debited)">
              <div className="border-b border-border/50 bg-background-subtle/30 p-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1 font-semibold text-emerald-700">
                    <ArrowUpRight className="h-3.5 w-3.5" /> Items Taken
                  </span>
                  <Link
                    href={`/sales/${replacementSale.id}`}
                    className="font-mono text-[10px] text-primary-active hover:underline"
                  >
                    Bill #{replacementSale.billNumber}
                  </Link>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-background-subtle/20 text-[10px] font-medium uppercase tracking-wider text-tertiary">
                      <th className="px-3 py-2">Item</th>
                      <th className="px-2 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Debited</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {replacementSale.items.map((item) => (
                      <tr key={item.id} className="text-primary">
                        <td className="px-3 py-2.5">
                          <p className="font-medium">{item.name}</p>
                          <p className="font-mono text-[10px] text-tertiary">{item.sku}</p>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-secondary">
                          {item.quantity}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums text-primary">
                          {formatMinor(item.lineTotalMinor)}
                        </td>
                      </tr>
                    ))}
                    {replacementSale.items.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-3 py-6 text-center text-tertiary">
                          No replacement items selected.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="border-t border-border bg-background-subtle/50">
                    <tr>
                      <td colSpan={2} className="px-3 py-2 text-[10px] font-semibold uppercase text-tertiary">
                        Total Debited
                      </td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums text-emerald-700">
                        {formatMinor(reconciliation.replacementTotalMinor)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          </div>

          <Card title="Financial Settlement Breakdown">
            <div className="p-4">
              <div className="rounded-lg bg-background-subtle p-3.5">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-tertiary">
                      Exchange Settlement Result
                    </span>
                    <h3 className="mt-0.5 text-base font-bold text-primary">
                      {reconciliation.settlementType === "EVEN" && "Even Value Exchange"}
                      {reconciliation.settlementType === "UPCHARGE" && "Customer Upcharge (Balance Collected)"}
                      {reconciliation.settlementType === "REFUND" && "Customer Refund (Balance Returned)"}
                    </h3>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] uppercase text-tertiary">Net Difference</span>
                    <p
                      className={`text-lg font-bold tabular-nums ${
                        reconciliation.differenceMinor > 0
                          ? "text-emerald-700"
                          : reconciliation.differenceMinor < 0
                            ? "text-rose-700"
                            : "text-primary"
                      }`}
                    >
                      {reconciliation.differenceMinor === 0
                        ? "₹0.00"
                        : reconciliation.differenceMinor > 0
                          ? `+${formatMinor(reconciliation.differenceMinor)}`
                          : `-${formatMinor(Math.abs(reconciliation.differenceMinor))}`}
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 border-t border-border/50 pt-3 text-[11px] sm:grid-cols-3">
                  <div>
                    <span className="text-tertiary">Returned Credit Applied:</span>
                    <p className="font-semibold text-primary">
                      {formatMinor(reconciliation.exchangeCreditAppliedMinor)}
                    </p>
                  </div>
                  <div>
                    <span className="text-tertiary">
                      {reconciliation.settlementType === "UPCHARGE" ? "Collected Tender:" : "Refund Tender:"}
                    </span>
                    <p className="font-semibold text-primary">
                      {reconciliation.settlementType === "EVEN"
                        ? "None (₹0.00)"
                        : reconciliation.tenderMethod
                          ? `${methodLabel(reconciliation.tenderMethod)} (${formatMinor(
                              reconciliation.settlementType === "UPCHARGE"
                                ? reconciliation.collectedMinor
                                : reconciliation.refundedMinor,
                            )})`
                          : "None"}
                    </p>
                  </div>
                  <div>
                    <span className="text-tertiary">Tender Reference:</span>
                    <p className="font-mono text-secondary">
                      {reconciliation.tenderReference || "—"}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Exchange Overview">
            <dl className="pb-2">
              <Row label="Store">{storeName}</Row>
              <Row label="Date & Time">{formatDateTime(createdAt)}</Row>
              <Row label="Cashier">{cashierName || "System / Unassigned"}</Row>
              <Row label="Reason">{reason || "Standard Customer Exchange"}</Row>
              <Row label="Original Sale">
                <Link href={`/sales/${originalSale.id}`} className="text-primary-active hover:underline">
                  #{originalSale.billNumber}
                </Link>
              </Row>
              <Row label="Replacement Bill">
                <Link href={`/sales/${replacementSale.id}`} className="text-primary-active hover:underline">
                  #{replacementSale.billNumber}
                </Link>
              </Row>
            </dl>
          </Card>

          <Card title="ERP Accounting Sync Status">
            <dl className="pb-2">
              <Row label="Overall Status">
                <Pill tone={sync.isFullySynced ? "success" : "warning"}>
                  {sync.isFullySynced ? "Fully Synced" : "Pending / Partial"}
                </Pill>
              </Row>
              <Row label="Return Voucher Sync">
                <Pill tone={returnSyncTone}>{sync.returnSyncStatus}</Pill>
              </Row>
              <Row label="Return ERP Invoice">
                {sync.returnInvoiceId ? <span className="font-mono">{sync.returnInvoiceId}</span> : "—"}
              </Row>
              <Row label="Replacement Bill Sync">
                <Pill tone={replacementSyncTone}>{sync.replacementSyncStatus}</Pill>
              </Row>
              <Row label="Replacement ERP Invoice">
                {sync.replacementInvoiceId ? (
                  <span className="font-mono">{sync.replacementInvoiceId}</span>
                ) : (
                  "—"
                )}
              </Row>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}
