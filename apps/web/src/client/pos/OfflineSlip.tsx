"use client";

import { useState } from "react";
import { formatMinor } from "@/server/sales/saleTotals";
import { needsPriceApproval, OFFLINE_SLIP_NOTICE, slipReference, type ApprovalOutcome, type QueuedBill } from "@/client/pos/offlineQueue";

/**
 * The temporary receipt for a bill taken offline, and the list of queued bills.
 *
 * Shared by both checkouts (/till and /pos), so it uses plain utility classes rather than either
 * screen's own tokens. The slip never shows a bill number: there is none until the server accepts
 * the bill. What it shows instead is a short slip reference, labelled as such, so the cashier can
 * find the bill in the queue later and reprint the real bill once it has synced.
 */

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) =>
    ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === '"' ? "&quot;" : "&#39;",
  );
}

function slipTime(epochMs: number): string {
  return new Date(epochMs).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function paymentLabel(payment: QueuedBill["slip"]["payments"][number]): string {
  return payment.method === "UPI" ? `UPI${payment.reference ? ` (ref ${payment.reference})` : ""}` : "Cash";
}

/** The slip as printable HTML. Exported for tests: what is printed must carry the notice. */
export function offlineSlipHtml(bill: QueuedBill): string {
  const s = bill.slip;
  const rows = s.lines
    .map(
      (line) =>
        `<tr><td>${escapeHtml(line.name)} x${line.quantity}</td><td class="r">${escapeHtml(formatMinor(line.lineTotalMinor))}</td></tr>`,
    )
    .join("");
  const pays = s.payments
    .map((p) => `<tr><td>${escapeHtml(paymentLabel(p))}</td><td class="r">${escapeHtml(formatMinor(p.amountMinor))}</td></tr>`)
    .join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Offline slip ${escapeHtml(slipReference(bill.idempotencyKey))}</title>
<style>body{font-family:system-ui,sans-serif;font-size:12px;width:72mm;margin:0 auto;padding:8px}h1{font-size:14px;margin:0}
.notice{border:2px solid #000;padding:6px;margin:8px 0;font-weight:700;text-align:center}table{width:100%;border-collapse:collapse}
td{padding:2px 0;vertical-align:top}.r{text-align:right}.t td{font-weight:700;border-top:1px dashed #000;padding-top:4px}</style></head>
<body><h1>${escapeHtml(s.storeName)}</h1><div>${escapeHtml(s.storeCode)} · Cashier ${escapeHtml(s.cashierName)}</div>
<div class="notice">${escapeHtml(OFFLINE_SLIP_NOTICE)}</div>
<div>Slip ref ${escapeHtml(slipReference(bill.idempotencyKey))} · ${escapeHtml(slipTime(bill.createdAt))}</div>
${s.customerName ? `<div>Customer: ${escapeHtml(s.customerName)}</div>` : ""}
<table>${rows}<tr class="t"><td>Total</td><td class="r">${escapeHtml(formatMinor(s.totalMinor))}</td></tr>${pays}</table>
<p>Keep this slip. Ask for your bill once the till is back online.</p></body></html>`;
}

export function printOfflineSlip(bill: QueuedBill): void {
  const win = window.open("", "_blank", "width=420,height=640");
  if (!win) return;
  win.document.write(offlineSlipHtml(bill));
  win.document.close();
  win.focus();
  win.print();
}

/** Shown in place of "Sale complete" when the bill was kept on the device. */
export function OfflineSlipCard({
  bill,
  onNewBill,
}: {
  bill: QueuedBill;
  onNewBill: () => void;
}) {
  const s = bill.slip;
  return (
    <div className="mx-auto w-full max-w-md space-y-4 text-slate-900" data-testid="offline-slip">
      <div className="text-center">
        <p className="text-sm font-semibold uppercase tracking-wider text-amber-700">Saved offline</p>
        <p className="mt-1 text-4xl font-bold tabular-nums">{formatMinor(s.totalMinor)}</p>
      </div>
      <p role="status" className="rounded-lg border-2 border-amber-500 bg-amber-50 px-3 py-2 text-center text-sm font-bold text-amber-900">
        {OFFLINE_SLIP_NOTICE}
      </p>
      <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm">
        <div className="flex justify-between text-xs text-slate-500">
          <span>Slip ref {slipReference(bill.idempotencyKey)}</span>
          <span>{slipTime(bill.createdAt)}</span>
        </div>
        <ul className="mt-2 space-y-1">
          {s.lines.map((line, index) => (
            <li key={index} className="flex justify-between gap-2">
              <span className="truncate">
                {line.name} × {line.quantity}
              </span>
              <span className="tabular-nums">{formatMinor(line.lineTotalMinor)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 border-t border-dashed border-slate-300 pt-2">
          {s.payments.map((p, index) => (
            <div key={index} className="flex justify-between text-xs text-slate-600">
              <span>{paymentLabel(p)}</span>
              <span className="tabular-nums">{formatMinor(p.amountMinor)}</span>
            </div>
          ))}
        </div>
      </div>
      <p className="text-center text-xs text-slate-600">
        The till sends this bill by itself when the internet returns. Find it under queued bills to
        reprint the real bill afterwards.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => printOfflineSlip(bill)}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          Print offline slip
        </button>
        <button
          type="button"
          onClick={onNewBill}
          className="min-h-11 rounded-lg bg-sky-700 px-5 text-sm font-semibold text-white hover:bg-sky-800"
        >
          New bill
        </button>
      </div>
    </div>
  );
}

function statusText(bill: QueuedBill): string {
  if (bill.status === "synced") return `Sent · Bill ${bill.sale?.billNumber ?? ""}`;
  if (bill.status === "failed") return "Refused by the server";
  return bill.attempts > 0 ? "Waiting to send (will retry)" : "Waiting to send";
}

type ApproveFn = (idempotencyKey: string, approval: { approverUserId: string; pin: string }) => Promise<ApprovalOutcome>;

/**
 * Owner D-13: a bill refused for a changed price or a withdrawn item is sent at the prices the
 * customer paid when an owner or store manager approves with their PIN. The PIN is typed here and
 * sent once; it is never stored on the device.
 */
function PriceApproval({
  bill,
  online,
  onApprove,
  loadApprovers,
}: {
  bill: QueuedBill;
  online: boolean;
  onApprove: ApproveFn;
  loadApprovers: () => Promise<{ id: string; name: string }[]>;
}) {
  const [open, setOpen] = useState(false);
  const [approvers, setApprovers] = useState<{ id: string; name: string }[] | null>(null);
  const [approverId, setApproverId] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setOpen(true);
    if (approvers === null) {
      const list = await loadApprovers().catch(() => []);
      setApprovers(list);
      setApproverId(list[0]?.id ?? "");
    }
  }

  async function submit() {
    setBusy(true);
    setError(null);
    const outcome = await onApprove(bill.idempotencyKey, { approverUserId: approverId, pin: pin.trim() });
    setBusy(false);
    setPin("");
    if (outcome.kind === "synced") return setOpen(false);
    if (outcome.kind === "not_found") return setError("This bill is no longer waiting for approval.");
    setError(outcome.error.message);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => void start()}
        disabled={!online}
        className="min-h-9 rounded-md border border-amber-400 bg-amber-50 px-3 text-xs font-semibold text-amber-900 disabled:opacity-40"
      >
        Manager approves price paid
      </button>
    );
  }
  return (
    <div className="mt-2 w-full space-y-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs" role="group" aria-label="Manager approval">
      <p className="text-amber-900">Sends this bill at the prices the customer paid. The approval is recorded.</p>
      {approvers === null ? (
        <p>Loading approvers…</p>
      ) : approvers.length === 0 ? (
        <p className="text-red-700">No owner or manager here has set an approval PIN yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Approver"
            value={approverId}
            onChange={(e) => setApproverId(e.target.value)}
            className="min-h-9 rounded-md border border-slate-300 bg-white px-2"
          >
            {approvers.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <input
            aria-label="Approver PIN"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            placeholder="PIN"
            className="min-h-9 w-24 rounded-md border border-slate-300 bg-white px-2"
          />
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !approverId || pin.trim().length < 4}
            className="min-h-9 rounded-md bg-amber-700 px-3 font-semibold text-white disabled:opacity-40"
          >
            {busy ? "Sending…" : "Approve and send"}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="min-h-9 rounded-md border border-slate-300 px-3">
            Cancel
          </button>
        </div>
      )}
      {error && <p className="text-red-700">{error}</p>}
    </div>
  );
}

/** Every bill this device is holding: pending, refused, and recently sent (for reprinting). */
export function QueuedBillsList({
  bills,
  online,
  replaying,
  onRetry,
  onSendNow,
  onApprove,
  loadApprovers,
}: {
  bills: QueuedBill[];
  online: boolean;
  replaying: boolean;
  onRetry: (idempotencyKey: string) => void;
  onSendNow: () => void;
  /** Owner D-13. Without it a refused bill can only be retried unchanged. */
  onApprove?: ApproveFn;
  loadApprovers?: () => Promise<{ id: string; name: string }[]>;
}) {
  const unsent = bills.filter((bill) => bill.status !== "synced").length;
  return (
    <div className="space-y-3 text-slate-900">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold">
          {online ? "Online" : "Offline"} · {unsent} bill{unsent === 1 ? "" : "s"} not sent
        </span>
        <button
          type="button"
          onClick={onSendNow}
          disabled={!online || replaying || unsent === 0}
          className="min-h-9 rounded-lg bg-sky-700 px-3 font-semibold text-white disabled:opacity-40"
        >
          {replaying ? "Sending…" : "Send now"}
        </button>
      </div>
      {bills.length === 0 ? (
        <p className="text-sm text-slate-500">No offline bills on this till.</p>
      ) : (
        <ul className="max-h-[60vh] space-y-2 overflow-y-auto" aria-label="Queued bills">
          {bills.map((bill) => (
            <li key={bill.idempotencyKey} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <div className="flex justify-between gap-2 font-semibold">
                <span>Slip ref {slipReference(bill.idempotencyKey)}</span>
                <span className="tabular-nums">{formatMinor(bill.slip.totalMinor)}</span>
              </div>
              <div className="mt-1 flex justify-between gap-2 text-xs text-slate-600">
                <span
                  className={
                    bill.status === "failed" ? "font-semibold text-red-700" : bill.status === "synced" ? "text-emerald-700" : ""
                  }
                >
                  {statusText(bill)}
                </span>
                <span>{slipTime(bill.createdAt)}</span>
              </div>
              {bill.lastError && bill.status !== "synced" && (
                <p className="mt-1 text-xs text-red-700">{bill.lastError.message}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {bill.status !== "synced" && (
                  <>
                    <button
                      type="button"
                      onClick={() => onRetry(bill.idempotencyKey)}
                      disabled={!online || replaying}
                      className="min-h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold disabled:opacity-40"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => printOfflineSlip(bill)}
                      className="min-h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold"
                    >
                      Print slip
                    </button>
                    {onApprove && loadApprovers && needsPriceApproval(bill) && (
                      <PriceApproval bill={bill} online={online} onApprove={onApprove} loadApprovers={loadApprovers} />
                    )}
                  </>
                )}
                {bill.status === "synced" && bill.sale && (
                  <a
                    href={`/sales/${bill.sale.id}`}
                    className="inline-flex min-h-9 items-center rounded-md border border-slate-300 px-3 text-xs font-semibold"
                  >
                    Reprint bill {bill.sale.billNumber}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The queued-bills list in a dialog, for the status rail and the header pill. */
export function QueuedBillsDialog({
  open,
  onClose,
  ...list
}: Parameters<typeof QueuedBillsList>[0] & { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-4">
      <div className="flex min-h-full items-center justify-center">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Offline bills"
          className="flex max-h-[calc(100vh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-5 shadow-2xl"
        >
          <div className="mb-3 flex shrink-0 items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Offline bills</h2>
            <button
              type="button"
              onClick={onClose}
              className="min-h-9 rounded-md px-3 text-xs font-semibold text-slate-600 hover:bg-slate-200"
            >
              Close
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <QueuedBillsList {...list} />
          </div>
        </div>
      </div>
    </div>
  );
}
