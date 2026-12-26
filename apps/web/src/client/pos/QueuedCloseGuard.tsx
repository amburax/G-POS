"use client";

import { useEffect, useState } from "react";
import { fetchApprovers, type Approver } from "@/client/pos/useOfflineQueue";

export interface QueueOverride {
  approverUserId: string;
  pin: string;
}

/**
 * Owner D-14: a shift can't close while this till still holds offline bills that have not been
 * sent, unless an owner or store manager approves with their PIN. Shown above a close button when
 * `unsent` > 0. The inputs carry names so a plain form (Cash & Day Close) posts them as they are;
 * `onChange` serves a close button that sends JSON (the till's quick close).
 */
export function QueuedCloseGuard({ unsent, onChange }: { unsent: number; onChange?: (override: QueueOverride | null) => void }) {
  const [approvers, setApprovers] = useState<Approver[] | null>(null);
  const [approverId, setApproverId] = useState("");
  const [pin, setPin] = useState("");

  useEffect(() => {
    if (unsent === 0 || approvers !== null) return;
    let live = true;
    void fetchApprovers()
      .catch(() => [] as Approver[])
      .then((list) => {
        if (!live) return;
        setApprovers(list);
        setApproverId(list[0]?.id ?? "");
      });
    return () => {
      live = false;
    };
  }, [unsent, approvers]);

  useEffect(() => {
    onChange?.(approverId && pin.length >= 4 ? { approverUserId: approverId, pin } : null);
  }, [approverId, pin, onChange]);

  if (unsent === 0) return null;
  return (
    <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <input type="hidden" name="unsentOfflineBills" value={unsent} />
      <p className="font-semibold">
        {unsent} offline bill{unsent === 1 ? "" : "s"} on this till {unsent === 1 ? "has" : "have"} not been sent yet.
      </p>
      <p className="text-xs">
        Send {unsent === 1 ? "it" : "them"} first from the offline bills list, or a manager approves closing now with their PIN.
      </p>
      {approvers === null ? (
        <p className="text-xs">Loading approvers…</p>
      ) : approvers.length === 0 ? (
        <p className="text-xs text-red-700">No owner or manager here has set an approval PIN yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <select
            name="queueApproverUserId"
            aria-label="Manager approving the close"
            value={approverId}
            onChange={(e) => setApproverId(e.target.value)}
            className="min-h-9 rounded-md border border-slate-300 bg-white px-2 text-sm"
          >
            {approvers.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <input
            name="queuePin"
            aria-label="Manager PIN"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            placeholder="PIN"
            className="min-h-9 w-24 rounded-md border border-slate-300 bg-white px-2 text-sm"
          />
        </div>
      )}
    </div>
  );
}
