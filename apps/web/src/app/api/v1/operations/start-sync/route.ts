import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { env } from "@/lib/env";
import { resolvePosContext } from "@/server/sales/posContext";
import { startBackgroundSync } from "@/server/ops/operations";
import { unauthorized } from "@/lib/apiError";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const token = (await cookies()).get(env.SESSION_COOKIE_NAME)?.value;
  const resolved = await resolvePosContext(token);

  let tenantId: string;
  let userId: string;
  let tenantRole: "OWNER" | "STAFF";
  let membershipRole: string | null;

  if (resolved.status === "ok") {
    tenantId = resolved.context.tenantId;
    userId = resolved.context.userId;
    tenantRole = resolved.context.tenantRole;
    membershipRole = resolved.context.membershipRole;
  } else {
    // Authenticated machine-to-machine service access using pre-shared secret
    const authHeader = req.headers.get("authorization");
    const requestedTenantId = req.headers.get("x-amburax-tenant-id");

    const configuredSecret = env.INTERNAL_SERVICE_KEY;
    const isBearerAuth =
      configuredSecret &&
      authHeader &&
      authHeader.startsWith("Bearer ") &&
      authHeader.slice(7).trim() === configuredSecret;

    if (isBearerAuth && requestedTenantId && requestedTenantId.trim()) {
      tenantId = requestedTenantId.trim();
      userId = "sys:sync-service";
      tenantRole = "OWNER";
      membershipRole = "STORE_MANAGER";
    } else {
      return unauthorized("start-sync");
    }
  }

  const res = startBackgroundSync({
    actor: { tenantId, userId, tenantRole, membershipRole },
  });

  return NextResponse.json({ status: "ok", result: res });
}
