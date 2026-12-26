import { verifyApprovalPin } from "@/server/identity/approvalPin";

/**
 * Owner D-14 (2026-12-26): a shift can't close while the till still holds bills taken offline and
 * not yet sent, unless an owner or store manager approves with their PIN.
 *
 * The queue lives on the till (IndexedDB), so only the till knows the count: it sends it with the
 * close. The server enforces the rule for what it is told and audits every override; a till that
 * hides its queue is outside what any server check can see.
 */
export type QueuedBillsVerdict =
  | { ok: true; unsent: number; approvedByUserId: string | null }
  | { ok: false; reason: string };

export async function checkQueuedBillsForClose(params: {
  tenantId: string;
  storeId: string;
  unsentOfflineBills?: number | null;
  override?: { approverUserId: string; pin: string } | null;
}): Promise<QueuedBillsVerdict> {
  const raw = Number(params.unsentOfflineBills ?? 0);
  const unsent = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  if (unsent === 0) return { ok: true, unsent: 0, approvedByUserId: null };

  const bills = `${unsent} offline bill${unsent === 1 ? "" : "s"}`;
  const override = params.override;
  if (!override?.approverUserId || !override.pin) {
    return {
      ok: false,
      reason: `${bills} on this till ${unsent === 1 ? "has" : "have"} not been sent yet. Send ${unsent === 1 ? "it" : "them"} first, or a manager approves closing with their PIN.`,
    };
  }
  const verdict = await verifyApprovalPin({
    tenantId: params.tenantId,
    storeId: params.storeId,
    approverUserId: override.approverUserId,
    pin: override.pin,
  });
  if (verdict.status === "locked") {
    return { ok: false, reason: "That approver's PIN is locked after too many wrong tries. Try again in 15 minutes." };
  }
  if (verdict.status === "wrong_pin") {
    return { ok: false, reason: `Wrong PIN. ${verdict.attemptsLeft} ${verdict.attemptsLeft === 1 ? "try" : "tries"} left before it locks.` };
  }
  if (verdict.status !== "ok") return { ok: false, reason: "That person can't approve closing in this store." };
  return { ok: true, unsent, approvedByUserId: override.approverUserId };
}
