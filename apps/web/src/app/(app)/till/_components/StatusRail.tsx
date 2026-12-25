"use client";

import Link from "next/link";
import type { SessionState } from "@/client/pos/session";
import type { PosDevice } from "@/client/pos/types";
import { Chip } from "./primitives";
import { useOfflineSync } from "@/client/pos/useOfflineSync";

/**
 * Who is selling, where, on what, and under which shift.
 *
 * Always on screen, never behind a menu. A cashier must be able to answer "am I on the right
 * till, in the right store, under my own shift" without navigating anywhere — that question
 * comes up exactly when something has gone wrong, which is the worst moment to go looking.
 *
 * No cash figure lives here: the opening cash is in the shift panel and the count is in Cash & Day
 * Close, which the rail links to while a shift is open.
 */

function shiftChip(state: SessionState) {
  switch (state.phase) {
    case "active":
      return <Chip tone="positive">Shift open</Chip>;
    case "opening":
      return <Chip tone="info">Opening…</Chip>;
    case "closing":
      return <Chip tone="info">Closing…</Chip>;
    case "closed":
      return <Chip tone="neutral">Shift closed</Chip>;
    case "conflict":
      return <Chip tone="critical">Another cashier</Chip>;
    case "unavailable":
      return <Chip tone="critical">Unavailable</Chip>;
    case "no_session":
      return <Chip tone="caution">No shift</Chip>;
    case "unknown":
      return <Chip tone="neutral">Checking…</Chip>;
  }
}

function openedAtLabel(state: SessionState): string | null {
  const session = state.phase === "active" ? state.session : null;
  if (!session) return null;
  const opened = new Date(session.openedAt);
  if (Number.isNaN(opened.getTime())) return null;
  return opened.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function StatusRail({
  cashierName,
  roleLabel,
  storeName,
  storeCode,
  device,
  session,
  online = true,
  unsentCount = 0,
  failedCount = 0,
  replaying = false,
  onOpenQueue,
}: {
  cashierName: string;
  roleLabel: string;
  storeName: string;
  storeCode: string;
  device: PosDevice | null;
  session: SessionState;
  /** From the offline queue: network state and how many bills this till still owes the server. */
  online?: boolean;
  unsentCount?: number;
  failedCount?: number;
  replaying?: boolean;
  onOpenQueue?: () => void;
}) {
  const since = openedAtLabel(session);
  const offline = useOfflineSync();

  return (
    <div
      aria-label="Till status"
      role="region"
      className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-amb-lg border border-amb-line bg-amb-raised px-4 py-3 text-amb-ink shadow-amb"
    >
      <Cell label="Cashier" value={cashierName} sub={roleLabel} />
      <Cell label="Store" value={storeName} sub={storeCode} />
      <Cell
        label="Terminal"
        value={device ? device.code : "Not selected"}
        sub={device ? device.name : "Choose a terminal to start"}
      />
      <div className="ml-auto flex items-center gap-3">
        {/* Network and offline queue (OFF-02). The count is every bill not yet on the server. */}
        {!online ? (
          <Chip tone="caution">Offline ({offline.catalogItemCount} cached items)</Chip>
        ) : replaying ? (
          <Chip tone="info">Sending queued bills…</Chip>
        ) : (
          <Chip tone="positive">Online</Chip>
        )}
        <button
          type="button"
          onClick={onOpenQueue}
          className={`inline-flex min-h-touch items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${
            failedCount > 0
              ? "border-red-300 bg-red-50 text-red-800"
              : unsentCount > 0
                ? "border-amber-300 bg-amber-100 text-amber-900"
                : "border-amb-line bg-amb-raised text-amb-ink-muted"
          }`}
          aria-label={`Offline bills: ${unsentCount} queued${failedCount > 0 ? `, ${failedCount} refused` : ""}`}
        >
          {unsentCount} queued{failedCount > 0 ? ` · ${failedCount} refused` : ""}
        </button>

        {since && (
          <span className="text-xs text-amb-ink-muted">
            Open since <span className="amb-tnum">{since}</span>
          </span>
        )}
        {device ? shiftChip(session) : <Chip tone="caution">No terminal</Chip>}
        {session.phase === "active" && (
          <Link
            href={`/cash/${session.session.id}`}
            className="amb-press inline-flex min-h-touch items-center rounded-amb bg-amb-accent px-4 text-sm font-semibold text-amb-accent-ink transition-colors hover:bg-amb-accent-hover"
          >
            Count cash &amp; close
          </Link>
        )}
      </div>
    </div>
  );
}

function Cell({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[0.65rem] font-semibold uppercase tracking-wider text-amb-ink-muted">
        {label}
      </p>
      <p className="truncate text-sm font-semibold">{value}</p>
      {sub && <p className="truncate text-xs text-amb-ink-muted">{sub}</p>}
    </div>
  );
}
