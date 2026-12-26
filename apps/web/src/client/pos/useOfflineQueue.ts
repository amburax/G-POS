"use client";

import { useEffect, useSyncExternalStore } from "react";
import { apiRequest } from "@/client/platform/apiClient";
import {
  enqueueBill,
  markForRetry,
  newQueuedBill,
  pruneSynced,
  queueCounts,
  replayQueue,
  sendWithPriceApproval,
  type ApprovalOutcome,
  type OfflineSaleRequest,
  type OfflineSlip,
  type QueueCounts,
  type QueueStorage,
  type QueuedBill,
  type ReplaySummary,
  type SaleAnswer,
} from "@/client/pos/offlineQueue";
import { indexedDbQueueStorage } from "@/client/pos/offlineStore";

/**
 * The offline checkout queue, shared by every part of the page that shows or feeds it.
 *
 * One module-level engine rather than per-component state: the till, its status rail and the
 * header pill all read the same queue, and only one replay may run at a time. Two components each
 * replaying would be safe (the server answers a repeated key with the original sale) but noisy, so
 * the engine runs one replay per tab and, where the browser offers Web Locks, one per device.
 *
 * Replay triggers: the browser's `online` event (ignores backoff), a periodic check that sends any
 * bill whose backoff has passed, page load, and a person pressing Retry.
 */

export interface OfflineQueueSnapshot {
  bills: QueuedBill[];
  counts: QueueCounts;
  online: boolean;
  replaying: boolean;
}

const EMPTY_SUMMARY: ReplaySummary = { synced: 0, failed: 0, stopped: false };
const SERVER_SNAPSHOT: OfflineQueueSnapshot = {
  bills: [],
  counts: { pending: 0, failed: 0, synced: 0, unsent: 0 },
  online: true,
  replaying: false,
};
/** How often the engine looks for a bill whose backoff has passed. */
export const REPLAY_POLL_MS = 10_000;

type Send = (request: OfflineSaleRequest) => Promise<SaleAnswer>;

const defaultSend: Send = (request) =>
  apiRequest("/api/v1/sales", { method: "POST", body: request, timeoutMs: 30_000 });

let storage: QueueStorage = indexedDbQueueStorage;
let send: Send = defaultSend;
let snapshot: OfflineQueueSnapshot = SERVER_SNAPSHOT;
const listeners = new Set<() => void>();
let running: Promise<ReplaySummary> | null = null;
let starts = 0;
let stopEngine: (() => void) | null = null;

function publish(patch: Partial<OfflineQueueSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  for (const listener of listeners) listener();
}

/** Tests only: swap the storage and the sender, and forget all state. */
export function configureOfflineQueue(options: { storage?: QueueStorage; send?: Send } = {}) {
  stopEngine?.();
  stopEngine = null;
  starts = 0;
  running = null;
  storage = options.storage ?? indexedDbQueueStorage;
  send = options.send ?? defaultSend;
  snapshot = SERVER_SNAPSHOT;
}

export async function refreshOfflineQueue(): Promise<void> {
  try {
    const bills = (await storage.getAll()).sort((a, b) => b.createdAt - a.createdAt);
    publish({ bills, counts: queueCounts(bills) });
  } catch {
    // No IndexedDB here (private window, old kiosk). Nothing can have been queued either.
  }
}

/**
 * Keep a bill on this device. Rejects if it could not be stored durably, in which case the caller
 * must not hand over a slip: nothing was kept.
 */
export async function queueOfflineBill(request: OfflineSaleRequest, slip: OfflineSlip): Promise<QueuedBill> {
  const bill = await enqueueBill(storage, newQueuedBill(request, slip, Date.now()));
  await refreshOfflineQueue();
  return bill;
}

function browserOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/** Send what is due now. `force` ignores the backoff (back online, or a person asked). */
export function replayOfflineQueue(force = false): Promise<ReplaySummary> {
  if (running) return running;
  running = (async () => {
    publish({ replaying: true });
    try {
      const run = () => replayQueue({ storage, send, now: Date.now, force });
      const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
      if (locks && typeof locks.request === "function") {
        // Another tab on this device already replaying is enough; this one skips the round.
        return await locks.request("amburax-offline-replay", { ifAvailable: true }, (lock) =>
          lock ? run() : EMPTY_SUMMARY,
        );
      }
      return await run();
    } catch {
      return EMPTY_SUMMARY;
    } finally {
      running = null;
      await refreshOfflineQueue();
      publish({ replaying: false });
    }
  })();
  return running;
}

/** Retry one bill now: a failed bill goes back to pending and the queue is sent. */
export async function retryOfflineBill(idempotencyKey: string): Promise<ReplaySummary> {
  if (running) await running;
  await markForRetry(storage, idempotencyKey);
  await refreshOfflineQueue();
  return replayOfflineQueue(true);
}

/**
 * Owner D-13: a manager approves sending one refused bill at the prices the customer paid. The PIN
 * goes in that one request only.
 */
export async function approveRefusedBill(
  idempotencyKey: string,
  approval: { approverUserId: string; pin: string },
): Promise<ApprovalOutcome> {
  if (running) await running;
  try {
    return await sendWithPriceApproval({ storage, send, now: Date.now, idempotencyKey, approval });
  } finally {
    await refreshOfflineQueue();
  }
}

export interface Approver {
  id: string;
  name: string;
}

/** The owner and managers of the signed-in store who can approve with a PIN (D-13, D-14). */
export async function fetchApprovers(): Promise<Approver[]> {
  const result = await apiRequest<{ approvers: Approver[] }>("/api/v1/pos/approvers");
  return result.ok ? result.data.approvers : [];
}

function startEngine(): () => void {
  const onOnline = () => {
    publish({ online: true });
    void replayOfflineQueue(true);
  };
  const onOffline = () => publish({ online: false });
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  publish({ online: browserOnline() });

  void (async () => {
    await pruneSynced(storage, Date.now()).catch(() => 0);
    await refreshOfflineQueue();
    if (browserOnline() && snapshot.counts.pending > 0) void replayOfflineQueue(false);
  })();

  const timer = window.setInterval(() => {
    if (browserOnline() && snapshot.counts.pending > 0) void replayOfflineQueue(false);
  }, REPLAY_POLL_MS);

  return () => {
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    window.clearInterval(timer);
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useOfflineQueue(): OfflineQueueSnapshot & {
  replayNow: () => Promise<ReplaySummary>;
  retry: (idempotencyKey: string) => Promise<ReplaySummary>;
  approveAtPaidPrice: typeof approveRefusedBill;
} {
  const state = useSyncExternalStore(subscribe, () => snapshot, () => SERVER_SNAPSHOT);

  useEffect(() => {
    starts += 1;
    if (starts === 1) stopEngine = startEngine();
    return () => {
      if (starts > 0) starts -= 1;
      if (starts === 0) {
        stopEngine?.();
        stopEngine = null;
      }
    };
  }, []);

  return { ...state, replayNow: () => replayOfflineQueue(true), retry: retryOfflineBill, approveAtPaidPrice: approveRefusedBill };
}
