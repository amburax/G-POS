"use client";

import { useState } from "react";
import { Wifi, WifiOff, RefreshCw, AlertTriangle } from "lucide-react";
import { fetchApprovers, useOfflineQueue } from "./useOfflineQueue";
import { QueuedBillsDialog } from "./OfflineSlip";

/**
 * Network state and the offline bill queue, in the header of every page.
 *
 * Mounting it starts the shared replay engine (useOfflineQueue), so bills queued at the counter
 * are sent as soon as the internet returns, whichever page is open. The server snapshot says
 * "online" and the real state is read after mount, so the first render matches on both sides.
 */
export function OfflineIndicatorPill() {
  const queue = useOfflineQueue();
  const [open, setOpen] = useState(false);
  const { unsent, failed } = queue.counts;

  const tone = !queue.online
    ? "bg-amber-100 text-amber-900 border border-amber-300"
    : failed > 0
      ? "bg-red-50 text-red-800 border border-red-300"
      : unsent > 0
        ? "bg-sky-100 text-sky-900 border border-sky-300"
        : "bg-emerald-50 text-emerald-800 border border-emerald-200";

  const label = !queue.online
    ? `Offline${unsent > 0 ? ` · ${unsent} queued` : ""}`
    : failed > 0
      ? `${failed} refused · ${unsent} queued`
      : unsent > 0
        ? `${unsent} queued`
        : "Online";

  return (
    <>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm transition-all ${tone}`}
          title={
            !queue.online
              ? "Offline. Cash and UPI bills are kept on this till and sent when the internet returns."
              : unsent > 0
                ? `${unsent} offline bill(s) not yet sent`
                : "Online, nothing queued"
          }
          aria-label={`Network and offline bills: ${label}`}
        >
          {!queue.online ? (
            <WifiOff className="h-3.5 w-3.5 text-amber-700" />
          ) : failed > 0 ? (
            <AlertTriangle className="h-3.5 w-3.5 text-red-700" />
          ) : unsent > 0 ? (
            <RefreshCw className={`h-3.5 w-3.5 text-sky-700 ${queue.replaying ? "animate-spin" : ""}`} />
          ) : (
            <Wifi className="h-3.5 w-3.5 text-emerald-600" />
          )}
          <span className={queue.online && unsent === 0 ? "hidden sm:inline" : ""}>{label}</span>
        </button>
      </div>

      <QueuedBillsDialog
        open={open}
        onClose={() => setOpen(false)}
        bills={queue.bills}
        online={queue.online}
        replaying={queue.replaying}
        onRetry={(key) => void queue.retry(key)}
        onSendNow={() => void queue.replayNow()}
        onApprove={queue.approveAtPaidPrice}
        loadApprovers={fetchApprovers}
      />
    </>
  );
}
