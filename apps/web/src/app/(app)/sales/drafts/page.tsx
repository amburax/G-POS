import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { ArrowLeft, Clock } from "lucide-react";
import { env } from "@/lib/env";
import { logError } from "@/lib/safeLog";
import { ServiceUnavailableScreen } from "@/app/ServiceUnavailableScreen";
import { resolvePosContext } from "@/server/sales/posContext";
import { getDraftsList, type DraftsListResult } from "@/server/sales/heldBillQueries";
import { DraftsRegisterClient } from "./DraftsRegisterClient";

export const metadata = {
  title: "Drafts & Held Bills | AMBURAX",
};

export default async function DraftsListPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(env.SESSION_COOKIE_NAME)?.value;
  if (!token) redirect("/auth/login");

  let resolved;
  try {
    resolved = await resolvePosContext(token);
  } catch (err) {
    logError("sales/drafts: context resolution failed", err);
    return <ServiceUnavailableScreen />;
  }

  if (resolved.status === "unauthorized") redirect("/auth/login");
  if (resolved.status === "no_store") redirect("/dashboard");
  const { context } = resolved;

  const sp = await searchParams;
  const rawPage = parseInt(sp.page ?? "1", 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = 20;

  let status: "ACTIVE" | "EXPIRED" | "ALL" = "ACTIVE";
  if (sp.status === "EXPIRED") status = "EXPIRED";
  else if (sp.status === "ALL") status = "ALL";

  let result: DraftsListResult;
  try {
    result = await getDraftsList({
      tenantId: context.tenantId,
      storeId: context.storeId,
      page,
      pageSize,
      status,
    });
  } catch (err) {
    logError("sales/drafts: query failed", err);
    return <ServiceUnavailableScreen />;
  }

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 p-4 sm:p-5 lg:p-6">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-tertiary">
            <Link href="/sales" className="flex items-center gap-1 transition-colors hover:text-primary">
              <ArrowLeft className="h-3.5 w-3.5" />
              Sales &amp; Transactions
            </Link>
          </nav>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-subtle text-primary">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-primary sm:text-2xl">
                Drafts &amp; Held Bills
              </h1>
              <p className="text-xs text-tertiary">
                Manage parked sales carts and pending drafts for {context.storeName}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-border bg-background-card px-3 py-1.5 text-xs font-medium text-secondary shadow-sm">
            Active Drafts: <strong className="font-semibold text-primary">{result.activeCount.toLocaleString("en-IN")}</strong>
          </span>
        </div>
      </div>

      <DraftsRegisterClient
        initialResult={result}
        currentStatus={status}
        storeName={context.storeName}
      />
    </div>
  );
}
