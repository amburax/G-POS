import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { env } from "@/lib/env";
import { logError } from "@/lib/safeLog";
import { apiError, unauthorized, noStore, serviceUnavailable } from "@/lib/apiError";
import { resolvePosContext } from "@/server/sales/posContext";
import { getCustomerDue } from "@/server/sales/customers";
import { db } from "@/server/db";

export const runtime = "nodejs";

/**
 * SEC-PRIV-01: Single-customer authorized Khata summary endpoint.
 *
 * Only invoked for an explicitly selected customer on authorized counters/screens,
 * ensuring sensitive debt balances are never leaked across general autocomplete searches.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const correlationId = req.headers.get("x-correlation-id") ?? randomUUID();
  const sessionToken = req.cookies.get(env.SESSION_COOKIE_NAME)?.value;

  try {
    const resolved = await resolvePosContext(sessionToken);
    if (resolved.status === "unauthorized") return unauthorized(correlationId);
    if (resolved.status === "no_store") return noStore(correlationId);

    const { id: customerId } = await params;
    if (!customerId) {
      return apiError({
        code: "invalid_request",
        message: "Customer ID is required.",
        status: 400,
        correlationId,
      });
    }

    const customer = await db.customer.findFirst({
      where: { id: customerId, tenantId: resolved.context.tenantId },
      select: { id: true, name: true, phone: true },
    });

    if (!customer) {
      return apiError({
        code: "not_found",
        message: "Customer not found.",
        status: 404,
        correlationId,
      });
    }

    const dueMinor = await getCustomerDue({
      tenantId: resolved.context.tenantId,
      customerId: customer.id,
    });

    return NextResponse.json(
      {
        status: "ok",
        customer: {
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
          dueMinor,
        },
        correlationId,
      },
      { status: 200 },
    );
  } catch (err) {
    logError("customers: get khata summary failed", err, { correlationId });
    return serviceUnavailable(correlationId, "Customer khata summary is temporarily unavailable.");
  }
}
