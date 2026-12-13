import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, RefreshCcw } from "lucide-react";
import { env } from "@/lib/env";
import { logError } from "@/lib/safeLog";
import { ServiceUnavailableScreen } from "@/app/ServiceUnavailableScreen";
import { resolvePosContext } from "@/server/sales/posContext";
import { getReturnsList, type ReturnsListResult } from "@/server/sales/returnQueries";
import { formatMinor } from "@/server/sales/saleTotals";

export const metadata = {
  title: "Returns & Refunds | AMBURAX",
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

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
}

export default async function ReturnsListPage({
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
    logError("sales/returns: context resolution failed", err);
    return <ServiceUnavailableScreen />;
  }

  if (resolved.status === "unauthorized") redirect("/auth/login");
  if (resolved.status === "no_store") redirect("/dashboard");
  const { context } = resolved;

  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const pageSize = 20;

  let result: ReturnsListResult;
  try {
    result = await getReturnsList({
      tenantId: context.tenantId,
      storeId: context.storeId,
      page,
      pageSize,
    });
  } catch (err) {
    logError("sales/returns: query failed", err);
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
              <RefreshCcw className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-primary sm:text-2xl">
                Returns &amp; Refunds
              </h1>
              <p className="text-xs text-tertiary">
                Track and inspect recorded merchandise returns for {context.storeName}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-border bg-background-card px-3 py-1.5 text-xs font-medium text-secondary shadow-sm">
            Total Returns: <strong className="font-semibold text-primary">{result.total.toLocaleString("en-IN")}</strong>
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-background-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-background-subtle/60 text-[11px] font-medium uppercase tracking-wider text-tertiary">
                <th scope="col" className="px-4 py-3">Return ID</th>
                <th scope="col" className="px-4 py-3">Date &amp; Time</th>
                <th scope="col" className="px-4 py-3">Original Bill</th>
                <th scope="col" className="px-4 py-3 text-right">Items</th>
                <th scope="col" className="px-4 py-3 text-right">Refund Total</th>
                <th scope="col" className="px-4 py-3">Reason</th>
                <th scope="col" className="px-4 py-3">ERP Sync</th>
                <th scope="col" className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {result.items.map((item) => {
                let erpTone: "success" | "warning" | "danger" | "neutral" = "neutral";
                let erpText = item.erpSyncStatus;
                if (item.erpSyncStatus === "SYNCED") {
                  erpTone = "success";
                  erpText = "Synced";
                } else if (item.erpSyncStatus === "FAILED") {
                  erpTone = "danger";
                  erpText = "Failed";
                } else if (item.erpSyncStatus === "PENDING") {
                  erpTone = "warning";
                  erpText = "Pending";
                }

                return (
                  <tr key={item.id} className="transition-colors hover:bg-background-hover/40">
                    <td className="px-4 py-3.5 font-mono text-[11px] font-medium text-primary">
                      {item.id}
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
                    <td className="px-4 py-3.5 text-right font-medium tabular-nums text-secondary">
                      {item.itemsCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold tabular-nums text-primary">
                      {formatMinor(item.totalRefundMinor)}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3.5 text-tertiary" title={item.reason ?? ""}>
                      {item.reason || "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <Pill tone={erpTone}>{erpText}</Pill>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <Link
                        href={`/sales/${item.originalSaleId}/returns/${item.id}`}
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
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center justify-center text-center">
                      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-background-subtle text-tertiary">
                        <RefreshCcw className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-medium text-primary">No returns found</p>
                      <p className="mt-1 text-xs text-tertiary">
                        No returns or refunds have been recorded for this store yet.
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
              of <span className="font-medium text-primary">{result.total}</span> returns
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={`/sales/returns?page=${page - 1}`}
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
                href={`/sales/returns?page=${page + 1}`}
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
