import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { env } from "@/lib/env";
import { logError } from "@/lib/safeLog";
import { apiError, forbidden, noStore, unauthorized } from "@/lib/apiError";
import { resolvePosContext } from "@/server/sales/posContext";
import { canAuthorizeReturn } from "@/server/sales/returnRoles";
import { receiveChannelReturn } from "@/server/commerce/channelOrders";

export const runtime = "nodejs";

/**
 * POST /api/v1/commerce/flipkart/orders/:channelOrderId/receive-return
 *
 * Owner D-17: the parcel of a Flipkart order cancelled or returned after dispatch is back. Returns
 * the sale in full (stock back, credit note, refund on the marketplace method). Only a person who
 * may authorise returns can do it. Repeating it changes nothing.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const correlationId = randomUUID();
  const { id } = await ctx.params;
  try {
    const resolved = await resolvePosContext(req.cookies.get(env.SESSION_COOKIE_NAME)?.value);
    if (resolved.status === "unauthorized") return unauthorized(correlationId);
    if (resolved.status === "no_store") return noStore(correlationId);
    const actor = {
      userId: resolved.context.userId,
      tenantRole: resolved.context.tenantRole,
      membershipRole: resolved.context.membershipRole,
    };
    if (!canAuthorizeReturn(actor)) {
      return forbidden(correlationId, "Only a store manager or the owner can receive a marketplace return.");
    }

    const result = await receiveChannelReturn({ tenantId: resolved.context.tenantId, channelOrderId: id, actor });
    if (result.status === "not_found") {
      return apiError({ code: "not_found", message: "Order not found.", status: 404, correlationId });
    }
    if (result.status === "error") {
      return apiError({ code: "bad_request", message: result.reason, status: 409, correlationId });
    }
    return NextResponse.json({ ok: true, ...result, correlationId });
  } catch (err) {
    logError("api:commerce:flipkart:receive-return", err, { correlationId });
    return apiError({ code: "server_error", message: "Receiving the return failed. Nothing was changed.", status: 500, correlationId });
  }
}
