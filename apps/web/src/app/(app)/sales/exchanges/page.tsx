import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, Repeat } from "lucide-react";
import { env } from "@/lib/env";
import { logError } from "@/lib/safeLog";
import { ServiceUnavailableScreen } from "@/app/ServiceUnavailableScreen";
import { resolvePosContext } from "@/server/sales/posContext";
import { getExchangesList, type ExchangesListResult } from "@/server/sales/exchangeQueries";
import { formatMinor } from "@/server/sales/saleTotals";

export const metadata = {
  title: "Exchanges | AMBURAX",
};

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

function methodLabel(method: string | null): string {
  if (!method) return "—";
  return method === "UPI" ? "UPI" : method.charAt(0) + method.slice(1).toLowerCase();
}

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
}

export default async function ExchangesListPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(env.SESSION_COOKIE_NAME)?.value;
  if (!token) redirect("/auth/login");

  let resolved;
  try {
    resolved = await resolvePosContext(token);
  } catch (err) {
    logError("sales/exchanges: context resolution failed", err);
    return <ServiceUnavailableScreen />;
  }

  if (resolved.status === "unauthorized") redirect("/auth/login");
  if (resolved.status === "no_store") redirect("/dashboard");
  const context = resolved.context;

  const sp = await searchParams;
  const rawPage = parseInt(sp.page ?? "1", 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = 25;

  let result: ExchangesListResult;
  try {
    result = await getExchangesList({
      tenantId: context.tenantId,
      storeId: context.storeId,
      page,
      pageSize,
    });
  } catch (err) {
    logError("sales/exchanges: query failed", err);
    return <ServiceUnavailableScreen />;
  }

  const totalPages = Math.max(1, Math.ceil(result.total / pageSize));
  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 p-4 sm:p-5 lg:p-6">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-tertiary">
            <Link href="/sales" className="flex items-center gap-1 transition-colors hover:text-primary">
              <ArrowLeft className="h-3.5 w-3.5" />
              Sales &amp; Transactions
            </Link>
          </nav>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-subtle text-primary">
              <Repeat className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-primary sm:text-2xl">
                Exchanges
              </h1>
              <p className="text-xs text-tertiary">
                Track and inspect paired merchandise exchanges for {context.storeName}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-border bg-background-card px-3 py-1.5 text-xs font-medium text-secondary shadow-sm">
            Total Exchanges: <strong className="font-semibold text-primary">{result.total.toLocaleString("en-IN")}</strong>
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-background-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-background-subtle/60 text-[11px] font-medium uppercase tracking-wider text-tertiary">
                <th scope="col" className="px-4 py-3">Exchange ID</th>
                <th scope="col" className="px-4 py-3">Date &amp; Time</th>
                <th scope="col" className="px-4 py-3">Original Bill</th>
                <th scope="col" className="px-4 py-3">Replacement Bill</th>
                <th scope="col" className="px-4 py-3 text-right">Items (In/Out)</th>
                <th scope="col" className="px-4 py-3 text-right">Credit / Debit</th>
                <th scope="col" className="px-4 py-3 text-right">Net Difference</th>
                <th scope="col" className="px-4 py-3">ERP Sync</th>
                <th scope="col" className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {result.items.map((item) => {
                const retSyncTone =
                  item.returnSyncStatus === "SYNCED"
                    ? "success"
                    : item.returnSyncStatus === "FAILED"
                      ? "danger"
                      : "warning";
                const repSyncTone =
                  item.replacementSyncStatus === "SYNCED"
                    ? "success"
                    : item.replacementSyncStatus === "FAILED"
                      ? "danger"
                      : "warning";

                return (
                  <tr key={item.amburaxExchangeId} className="transition-colors hover:bg-background-hover/40">
                    <td className="px-4 py-3.5 font-mono text-[11px] font-medium text-primary">
                      {item.amburaxExchangeId}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-secondary">
                      {formatDateTime(item.createdAt)}
                    </td>
                    <td className="px-4 py-3.5">
                      <Link
                        href={`/sales/${item.originalSaleId}`}
                        className="font-medium text-primary-active hover:underline"
                      >
                        {item.originalBillNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      {item.replacementSaleId ? (
                        <Link
                          href={`/sales/${item.replacementSaleId}`}
                          className="font-medium text-primary-active hover:underline"
                        >
                          {item.replacementBillNumber}
                        </Link>
                      ) : (
                        <span className="italic text-tertiary">Incomplete</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium tabular-nums text-secondary">
                      {item.returnedItemsCount} / {item.replacementItemsCount}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-medium tabular-nums text-secondary">
                      <span className="text-rose-700">{formatMinor(item.returnedCreditMinor)}</span>
                      <span className="mx-1 text-tertiary">/</span>
                      <span className="text-emerald-700">{formatMinor(item.replacementTotalMinor)}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-bold tabular-nums">
                      {item.differenceMinor === 0 && (
                        <span className="text-primary">₹0.00 (Even)</span>
                      )}
                      {item.differenceMinor > 0 && (
                        <span className="text-emerald-700">
                          +{formatMinor(item.differenceMinor)}
                          {item.tenderMethod ? ` (${methodLabel(item.tenderMethod)})` : ""}
                        </span>
                      )}
                      {item.differenceMinor < 0 && (
                        <span className="text-rose-700">
                          -{formatMinor(Math.abs(item.differenceMinor))}
                          {item.tenderMethod ? ` (${methodLabel(item.tenderMethod)})` : ""}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1 text-[10px]">
                          <span className="text-tertiary">Ret:</span>
                          <Pill tone={retSyncTone}>{item.returnSyncStatus}</Pill>
                        </div>
                        {item.replacementSyncStatus && (
                          <div className="flex items-center gap-1 text-[10px]">
                            <span className="text-tertiary">Sale:</span>
                            <Pill tone={repSyncTone}>{item.replacementSyncStatus}</Pill>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <Link
                        href={`/sales/${item.originalSaleId}/exchanges/${item.amburaxExchangeId}`}
                        className="amb-press inline-flex items-center gap-1 rounded-md border border-border bg-background-card px-2.5 py-1 text-[11px] font-medium text-secondary shadow-sm transition-colors hover:bg-background-hover hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-focus"
                      >
                        <FileText className="h-3 w-3 text-tertiary" />
                        View
                      </Link>
                    </td>
                  </tr>
                );
              })}

              {result.items.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center justify-center text-center">
                      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-background-subtle text-tertiary">
                        <Repeat className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-medium text-primary">No exchanges found</p>
                      <p className="mt-1 text-xs text-tertiary">
                        No paired merchandise exchanges have been recorded for this store yet.
                      </p>
                      <Link
                        href="/sales"
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-border bg-background-card px-3 py-1.5 text-xs font-medium text-secondary shadow-sm hover:text-primary"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        View Sales Ledger
                      </Link>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {result.total > pageSize && (
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-tertiary">
            <div>
              Showing{" "}
              <span className="font-medium text-primary">{(page - 1) * pageSize + 1}</span>{" "}
              to{" "}
              <span className="font-medium text-primary">{Math.min(page * pageSize, result.total)}</span>{" "}
              of <span className="font-medium text-primary">{result.total}</span> exchanges
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={`/sales/exchanges?page=${page - 1}`}
                aria-disabled={!hasPrev}
                tabIndex={hasPrev ? 0 : -1}
                className={`inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium transition-colors ${
                  hasPrev
                    ? "bg-background-card text-secondary shadow-sm hover:bg-background-hover hover:text-primary"
                    : "pointer-events-none text-tertiary opacity-40"
                }`}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </Link>
              <span className="px-2 text-xs font-medium text-secondary">
                Page {page} of {totalPages}
              </span>
              <Link
                href={`/sales/exchanges?page=${page + 1}`}
                aria-disabled={!hasNext}
                tabIndex={hasNext ? 0 : -1}
                className={`inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium transition-colors ${
                  hasNext
                    ? "bg-background-card text-secondary shadow-sm hover:bg-background-hover hover:text-primary"
                    : "pointer-events-none text-tertiary opacity-40"
                }`}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
