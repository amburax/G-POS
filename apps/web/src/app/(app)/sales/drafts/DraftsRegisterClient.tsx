"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Clock,
  User,
  Package,
  Trash2,
  Play,
  Eye,
  X,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ShoppingCart,
  Loader2,
  FileText,
} from "lucide-react";
import { formatMinor } from "@/server/sales/saleTotals";
import type { DraftsListItem, DraftsListResult } from "@/server/sales/heldBillQueries";

interface DraftsRegisterClientProps {
  initialResult: DraftsListResult;
  currentStatus: "ACTIVE" | "EXPIRED" | "ALL";
  storeName: string;
}

function Pill({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: "success" | "warning" | "danger" | "neutral" | "info";
}) {
  const tones = {
    success: "border-emerald-200 bg-emerald-100 text-emerald-800",
    warning: "border-amber-200 bg-amber-100 text-amber-800",
    danger: "border-rose-200 bg-rose-100 text-rose-800",
    neutral: "border-gray-200 bg-gray-100 text-gray-800",
    info: "border-sky-200 bg-sky-100 text-sky-800",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium leading-tight ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

function formatDateTime(date: Date | string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(date));
}

export function DraftsRegisterClient({
  initialResult,
  currentStatus,
  storeName,
}: DraftsRegisterClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedBill, setSelectedBill] = useState<DraftsListItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const { items, total, page, pageSize, activeCount, expiredCount } = initialResult;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  const handleResume = async (bill: DraftsListItem) => {
    setActionError(null);
    setActionInProgress(bill.id);

    try {
      const res = await fetch(`/api/v1/sales/held-bills/${bill.id}/resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedVersion: bill.version }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error?.message || data?.message || "Failed to resume held bill.");
      }

      const resumedItems = data?.heldBill?.items ?? bill.items;
      const cartLines = (resumedItems || []).map((item: {
        variantId?: string;
        quantity: number;
        productName?: string;
        imageUrl?: string | null;
        priceMinor?: number;
        mrpMinor?: number | null;
        taxRateBp?: number;
        taxRateMode?: "FIXED" | "APPAREL_SLAB";
        taxTreatment?: string;
        sku?: string;
        size?: string | null;
        colour?: string | null;
        variant?: {
          id?: string;
          sku?: string;
          size?: string | null;
          colour?: string | null;
          priceMinor?: number;
          mrpMinor?: number | null;
          taxRateBp?: number;
          taxRateMode?: "FIXED" | "APPAREL_SLAB";
          taxTreatment?: string;
          product?: { name?: string; imageUrl?: string | null };
        };
      }) => ({
        variantId: item.variant?.id ?? item.variantId,
        productName: item.variant?.product?.name ?? item.productName ?? "Product",
        imageUrl: item.variant?.product?.imageUrl ?? item.imageUrl ?? null,
        unitPriceMinor: item.variant?.priceMinor ?? item.priceMinor ?? 0,
        mrpMinor: item.variant?.mrpMinor ?? item.mrpMinor ?? null,
        taxRateBp: item.variant?.taxRateBp ?? item.taxRateBp ?? 0,
        taxRateMode: item.variant?.taxRateMode ?? item.taxRateMode ?? "FIXED",
        taxTreatment: item.variant?.taxTreatment ?? item.taxTreatment ?? "UNSPECIFIED",
        stockQuantity: null,
        sku: item.variant?.sku ?? item.sku ?? "",
        size: item.variant?.size ?? item.size ?? null,
        colour: item.variant?.colour ?? item.colour ?? null,
        quantity: item.quantity,
      }));

      try {
        sessionStorage.setItem("amburax_pos_resumed_cart", JSON.stringify(cartLines));
      } catch {
        // ignore storage errors
      }

      router.push("/pos");
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Failed to resume bill.");
      startTransition(() => {
        router.refresh();
      });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleDiscard = async (bill: DraftsListItem) => {
    if (!window.confirm("Are you sure you want to discard this held bill? This cannot be undone.")) {
      return;
    }

    setActionError(null);
    setActionInProgress(bill.id);

    try {
      const res = await fetch(`/api/v1/sales/held-bills/${bill.id}/discard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedVersion: bill.version }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error?.message || data?.message || "Failed to discard bill.");
      }

      startTransition(() => {
        router.refresh();
      });
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Failed to discard bill.");
    } finally {
      setActionInProgress(null);
    }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-lg border border-border bg-background-card p-1 shadow-sm">
          <Link
            href="/sales/drafts?status=ACTIVE"
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              currentStatus === "ACTIVE"
                ? "bg-primary text-background-card"
                : "text-secondary hover:bg-background-hover hover:text-primary"
            }`}
          >
            <span>Active Drafts</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                currentStatus === "ACTIVE"
                  ? "bg-background-card/20 text-background-card"
                  : "bg-background-subtle text-secondary"
              }`}
            >
              {activeCount}
            </span>
          </Link>

          <Link
            href="/sales/drafts?status=EXPIRED"
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              currentStatus === "EXPIRED"
                ? "bg-primary text-background-card"
                : "text-secondary hover:bg-background-hover hover:text-primary"
            }`}
          >
            <span>Expired</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                currentStatus === "EXPIRED"
                  ? "bg-background-card/20 text-background-card"
                  : "bg-background-subtle text-secondary"
              }`}
            >
              {expiredCount}
            </span>
          </Link>

          <Link
            href="/sales/drafts?status=ALL"
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              currentStatus === "ALL"
                ? "bg-primary text-background-card"
                : "text-secondary hover:bg-background-hover hover:text-primary"
            }`}
          >
            <span>All Register</span>
          </Link>
        </div>

        <Link
          href="/pos"
          className="amb-press inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-background-card shadow-sm hover:opacity-95"
        >
          <ShoppingCart className="h-3.5 w-3.5" />
          <span>Open POS Till</span>
        </Link>
      </div>

      {actionError && (
        <div className="mb-4 flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-500 hover:text-rose-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-background-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-background-subtle/60 text-[11px] font-medium uppercase tracking-wider text-tertiary">
                <th scope="col" className="px-4 py-3">Draft ID</th>
                <th scope="col" className="px-4 py-3">Created</th>
                <th scope="col" className="px-4 py-3">Parked By</th>
                <th scope="col" className="px-4 py-3">Expiry Window</th>
                <th scope="col" className="px-4 py-3 text-right">Items / Units</th>
                <th scope="col" className="px-4 py-3 text-right">Est. Total</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {items.map((bill) => {
                let statusTone: "success" | "warning" | "danger" | "neutral" | "info" = "neutral";
                let statusLabel: string = bill.status;

                if (bill.status === "ACTIVE") {
                  statusTone = "success";
                  statusLabel = "Active";
                } else if (bill.status === "EXPIRED") {
                  statusTone = "danger";
                  statusLabel = "Expired";
                } else if (bill.status === "RESUMED") {
                  statusTone = "info";
                  statusLabel = "Resumed";
                } else if (bill.status === "DISCARDED") {
                  statusTone = "neutral";
                  statusLabel = "Discarded";
                }

                const isActionLoading = actionInProgress === bill.id;

                return (
                  <tr key={bill.id} className="transition-colors hover:bg-background-hover/40">
                    <td className="px-4 py-3.5 font-mono text-[11px] font-medium text-primary">
                      {bill.id.slice(0, 12)}...
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-secondary">
                      {formatDateTime(bill.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-medium text-primary">
                      <div className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-tertiary" />
                        <span>{bill.heldByUserName}</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-secondary">
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-tertiary" />
                        <span className={bill.status === "EXPIRED" ? "font-medium text-rose-600" : ""}>
                          {bill.timeRemainingFormatted}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-medium tabular-nums text-secondary">
                      {bill.itemCount} line{bill.itemCount === 1 ? "" : "s"} ({bill.totalUnits} pcs)
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold tabular-nums text-primary">
                      {formatMinor(bill.estimatedTotalMinor)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <Pill tone={statusTone}>{statusLabel}</Pill>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedBill(bill)}
                          title="Inspect items in this draft"
                          className="amb-press inline-flex items-center gap-1 rounded-md border border-border bg-background-card px-2.5 py-1 text-[11px] font-medium text-secondary shadow-sm transition-colors hover:bg-background-hover hover:text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-focus"
                        >
                          <Eye className="h-3 w-3 text-tertiary" />
                          <span>View</span>
                        </button>

                        {bill.status === "ACTIVE" && (
                          <>
                            <button
                              type="button"
                              disabled={isActionLoading || isPending}
                              onClick={() => handleResume(bill)}
                              title="Resume draft at the till"
                              className="amb-press inline-flex items-center gap-1 rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition-colors hover:bg-sky-700 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-focus"
                            >
                              {isActionLoading ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Play className="h-3 w-3 fill-current" />
                              )}
                              <span>Resume</span>
                            </button>

                            <button
                              type="button"
                              disabled={isActionLoading || isPending}
                              onClick={() => handleDiscard(bill)}
                              title="Discard this draft"
                              className="amb-press inline-flex items-center rounded-md border border-rose-200 bg-background-card p-1 text-[11px] font-medium text-rose-600 shadow-sm transition-colors hover:bg-rose-50 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-focus"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center justify-center text-center">
                      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-background-subtle text-tertiary">
                        <FileText className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-medium text-primary">
                        {currentStatus === "ACTIVE"
                          ? "No active drafts"
                          : currentStatus === "EXPIRED"
                            ? "No expired drafts"
                            : "No drafts found"}
                      </p>
                      <p className="mt-1 text-xs text-tertiary">
                        {currentStatus === "ACTIVE"
                          ? `There are no parked bills waiting at ${storeName}.`
                          : "Held carts and draft transactions will appear here."}
                      </p>
                      <Link
                        href="/pos"
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-border bg-background-card px-3 py-1.5 text-xs font-semibold text-secondary shadow-sm hover:text-primary"
                      >
                        <ShoppingCart className="h-3.5 w-3.5" />
                        Go to POS Till
                      </Link>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {total > pageSize && (
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-tertiary">
            <div>
              Showing{" "}
              <span className="font-medium text-primary">{(page - 1) * pageSize + 1}</span>{" "}
              to{" "}
              <span className="font-medium text-primary">{Math.min(page * pageSize, total)}</span>{" "}
              of <span className="font-medium text-primary">{total}</span> drafts
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={`/sales/drafts?status=${currentStatus}&page=${page - 1}`}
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
                href={`/sales/drafts?status=${currentStatus}&page=${page + 1}`}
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

      {selectedBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-0">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity"
            onClick={() => setSelectedBill(null)}
          />

          <div className="relative z-10 w-full max-w-xl transform overflow-hidden rounded-xl border border-border bg-background-card text-left shadow-2xl transition-all">
            <div className="flex items-center justify-between border-b border-border px-6 py-4">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-primary">
                  <Package className="h-4 w-4 text-primary-active" />
                  Draft Bill Items
                </h3>
                <p className="text-[11px] text-tertiary">
                  Held by {selectedBill.heldByUserName} · {formatDateTime(selectedBill.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBill(null)}
                className="rounded-lg p-1.5 text-tertiary hover:bg-background-hover hover:text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6">
              <div className="max-h-[50vh] divide-y divide-border/60 overflow-y-auto pr-1">
                {selectedBill.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between py-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs font-semibold text-primary">
                        {item.productName}
                      </span>
                      <div className="flex items-center gap-2 text-[11px] text-tertiary">
                        <span>SKU: {item.sku}</span>
                        {(item.size || item.colour) && (
                          <span>{[item.colour, item.size].filter(Boolean).join(" / ")}</span>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-bold tabular-nums text-primary">
                        {formatMinor(item.lineTotalMinor)}
                      </div>
                      <div className="text-[11px] tabular-nums text-tertiary">
                        {item.quantity} × {formatMinor(item.priceMinor)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
                <span className="text-xs font-medium text-secondary">
                  Estimated Bill Total:
                </span>
                <span className="text-sm font-bold tabular-nums text-primary">
                  {formatMinor(selectedBill.estimatedTotalMinor)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border bg-background-subtle/50 px-6 py-3">
              <button
                type="button"
                onClick={() => setSelectedBill(null)}
                className="rounded-lg border border-border bg-background-card px-3 py-1.5 text-xs font-medium text-secondary hover:text-primary"
              >
                Close
              </button>
              {selectedBill.status === "ACTIVE" && (
                <button
                  type="button"
                  onClick={() => {
                    const bill = selectedBill;
                    setSelectedBill(null);
                    handleResume(bill);
                  }}
                  className="amb-press inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-sky-700"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Resume in POS
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
