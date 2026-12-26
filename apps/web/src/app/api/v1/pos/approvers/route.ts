import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { env } from "@/lib/env";
import { logError } from "@/lib/safeLog";
import { apiError, unauthorized, noStore } from "@/lib/apiError";
import { resolvePosContext } from "@/server/sales/posContext";
import { listApprovers } from "@/server/identity/approvalPin";

export const runtime = "nodejs";

/**
 * GET /api/v1/pos/approvers
 *
 * Who can approve with a PIN in the signed-in store: the owner and the store's managers who have
 * set one. Names and ids only, the same list the POS page already renders. Used by the offline
 * bills list (owner D-13: send a refused bill at the price paid) and the shift close (owner D-14:
 * close with bills still queued).
 */
export async function GET(req: NextRequest) {
  const correlationId = randomUUID();
  try {
    const resolved = await resolvePosContext(req.cookies.get(env.SESSION_COOKIE_NAME)?.value);
    if (resolved.status === "unauthorized") return unauthorized(correlationId);
    if (resolved.status === "no_store") return noStore(correlationId);
    const approvers = await listApprovers({ tenantId: resolved.context.tenantId, storeId: resolved.context.storeId });
    return NextResponse.json({ status: "ok", approvers, correlationId });
  } catch (err) {
    logError("pos approvers: list failed", err, { correlationId });
    return apiError({ code: "server_error", message: "Could not load approvers.", status: 500, correlationId });
  }
}
