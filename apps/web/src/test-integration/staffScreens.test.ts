import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { createSession } from "@/server/identity/session";
import { resolvePosContext } from "@/server/sales/posContext";
import {
  listTenantStaff,
  toggleStaffStatus,
  updateStaffModulePermissions,
  updateStaffRole,
} from "@/server/identity/staffPermissionsService";
import { GET as activeStaffRoute } from "@/app/api/v1/staff/active/route";
import { GET as punchStatusRoute, POST as punchRoute } from "@/app/api/v1/staff/attendance/punch/route";
import { DELETE as removeStaffRoute, PATCH as updateRoleRoute } from "@/app/api/v1/staff/[userId]/route";
import { FIXTURE_PASSWORD_HASH, IDS, db, resetDatabase, seedTwoTenants } from "./db";

/**
 * STF-01 (staff, attendance, leave, shift screens: app/(app)/staff) and STF-02 (role permissions:
 * settings/security/permissions), through the API routes and server functions behind them, against
 * real PostgreSQL, with permission enforcement.
 *
 * Already covered elsewhere and not repeated: attendance flags, corrections, shift planning and
 * leave (staffE5.test.ts); punch order and roster (opsScreens.test.ts); module-list history
 * (staffModulePermissions.test.ts); service branches with a mocked database
 * (src/test/staffPermissionsService.test.ts); the permissions page's owner gate
 * (src/test/permissionsPageAccess.test.tsx).
 */

const CASHIER = "u-cashier-aaaaaaaaaaaaaaaa";
const DISABLED = "u-disabled-aaaaaaaaaaaaaaa";

beforeEach(async () => {
  await resetDatabase();
  await seedTwoTenants();
  for (const [id, name, status] of [
    [CASHIER, "Cara Cashier", "ACTIVE"],
    [DISABLED, "Dev Disabled", "DISABLED"],
  ] as const) {
    await db.user.create({
      data: { id, tenantId: IDS.tenantA, email: `${id}@example.com`, passwordHash: FIXTURE_PASSWORD_HASH, name, status },
    });
    await db.storeMembership.create({ data: { tenantId: IDS.tenantA, userId: id, storeId: IDS.storeA, role: "CASHIER" } });
  }
});

afterAll(async () => {
  await resetDatabase();
});

async function token(userId: string, tenantId: string = IDS.tenantA) {
  return (await createSession({ userId, tenantId, ip: "127.0.0.1", userAgent: "vitest" })).token;
}

function req(url: string, method: string, tok: string | null, body?: unknown) {
  const headers = new Headers({ "content-type": "application/json" });
  if (tok) headers.set("cookie", `${env.SESSION_COOKIE_NAME}=${tok}`);
  return new NextRequest(`http://127.0.0.1${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

const userParams = (userId: string) => ({ params: Promise.resolve({ userId }) });

describe("STF-01 staff list for the till (GET /api/v1/staff/active)", () => {
  it("lists this store's active people only, and needs a session", async () => {
    const res = await activeStaffRoute(req("/api/v1/staff/active", "GET", await token(CASHIER)));
    expect(res.status).toBe(200);
    const { staff } = (await res.json()) as { staff: { id: string; role: string }[] };
    expect(staff.map((s) => [s.id, s.role])).toEqual([
      [CASHIER, "CASHIER"],
      [IDS.ownerA, "OWNER"],
    ]);
    expect((await activeStaffRoute(req("/api/v1/staff/active", "GET", null))).status).toBe(401);
  });
});

describe("STF-01 clock in and out (/api/v1/staff/attendance/punch)", () => {
  it("a member clocks in and out in order; the status follows", async () => {
    const t = await token(CASHIER);
    const url = "/api/v1/staff/attendance/punch";
    expect(await (await punchStatusRoute(req(url, "GET", t))).json()).toMatchObject({ clockedIn: false, lastPunchAt: null });

    expect((await punchRoute(req(url, "POST", t, { logType: "OUT" }))).status).toBe(409);
    const inRes = await punchRoute(req(url, "POST", t, { logType: "IN" }));
    expect(inRes.status).toBe(200);
    expect(await inRes.json()).toMatchObject({ ok: true, logType: "IN", clockedIn: true });
    expect(await (await punchStatusRoute(req(url, "GET", t))).json()).toMatchObject({ clockedIn: true, storeName: "Store A" });
    expect(await db.staffCheckin.count({ where: { userId: CASHIER, storeId: IDS.storeA } })).toBe(1);
  });

  it("someone with no place in the store is refused, and nothing is recorded", async () => {
    const res = await punchRoute(req("/api/v1/staff/attendance/punch", "POST", await token(IDS.staffA), { logType: "IN" }));
    expect(res.status).toBe(403);
    expect(await db.staffCheckin.count()).toBe(0);
  });
});

describe("STF-01 change a role or remove someone (/api/v1/staff/[userId])", () => {
  it("only the owner may change roles or remove people", async () => {
    const cashier = await token(CASHIER);
    expect((await updateRoleRoute(req("/x", "PATCH", cashier, { role: "STORE_MANAGER" }), userParams(DISABLED))).status).toBe(403);
    expect((await removeStaffRoute(req("/x", "DELETE", cashier), userParams(DISABLED))).status).toBe(403);
    expect(await db.storeMembership.findMany({ where: { userId: DISABLED } })).toMatchObject([{ role: "CASHIER" }]);
  });

  it("the owner changes a role, audited; the owner's own row and strangers are refused", async () => {
    const owner = await token(IDS.ownerA);
    const ok = await updateRoleRoute(req("/x", "PATCH", owner, { role: "STORE_MANAGER" }), userParams(CASHIER));
    expect(ok.status).toBe(200);
    expect(await db.storeMembership.findFirst({ where: { userId: CASHIER } })).toMatchObject({ role: "STORE_MANAGER" });
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: "staff.role_updated" } });
    expect(audit.metadata).toMatchObject({ targetUserId: CASHIER, previousRole: "CASHIER", newRole: "STORE_MANAGER" });

    expect((await updateRoleRoute(req("/x", "PATCH", owner, { role: "CASHIER" }), userParams(IDS.ownerA))).status).toBe(400);
    expect((await updateRoleRoute(req("/x", "PATCH", owner, { role: "CASHIER" }), userParams(IDS.ownerB))).status).toBe(404);
    expect((await updateRoleRoute(req("/x", "PATCH", owner, { role: "OWNER" }), userParams(CASHIER))).status).toBe(400);
  });

  it("offers exactly the store roles the rest of the system knows", async () => {
    const owner = await token(IDS.ownerA);
    // "STAFF" is not a store role: no permission check knows it, so the person could no longer sell.
    expect((await updateRoleRoute(req("/x", "PATCH", owner, { role: "STAFF" }), userParams(CASHIER))).status).toBe(400);
    expect(await db.storeMembership.findFirst({ where: { userId: CASHIER } })).toMatchObject({ role: "CASHIER" });

    for (const role of ["SALES_ASSOCIATE", "INVENTORY_MANAGER", "ACCOUNTANT", "STORE_MANAGER", "CASHIER"]) {
      const res = await updateRoleRoute(req("/x", "PATCH", owner, { role }), userParams(CASHIER));
      expect(res.status, role).toBe(200);
      expect(await db.storeMembership.findFirst({ where: { userId: CASHIER } })).toMatchObject({ role });
    }
  });

  it("the owner removes someone from the store, audited; the owner can't be removed", async () => {
    const owner = await token(IDS.ownerA);
    expect((await removeStaffRoute(req("/x", "DELETE", owner), userParams(CASHIER))).status).toBe(200);
    expect(await db.storeMembership.count({ where: { userId: CASHIER } })).toBe(0);
    expect(await db.auditLog.count({ where: { action: "staff.removed" } })).toBe(1);

    expect((await removeStaffRoute(req("/x", "DELETE", owner), userParams(IDS.ownerA))).status).toBe(400);
    expect((await removeStaffRoute(req("/x", "DELETE", owner), userParams(CASHIER))).status).toBe(404);
    expect(await db.storeMembership.count({ where: { userId: IDS.ownerA } })).toBe(1);
  });
});

describe("STF-02 role permissions (staffPermissionsService on a real database)", () => {
  it("lists this tenant's team with stores, live invitations only and each person's latest module list", async () => {
    const inv = (email: string, extra: Record<string, unknown> = {}) => ({
      tenantId: IDS.tenantA,
      storeId: IDS.storeA,
      email,
      role: "CASHIER",
      inviterUserId: IDS.ownerA,
      tokenHash: `hash-${email}`,
      expiresAt: new Date(Date.now() + 86_400_000),
      ...extra,
    });
    await db.invitation.createMany({
      data: [
        inv("live@example.com"),
        inv("expired@example.com", { expiresAt: new Date(Date.now() - 1000) }),
        inv("revoked@example.com", { revokedAt: new Date() }),
        inv("accepted@example.com", { acceptedAt: new Date() }),
      ],
    });
    await updateStaffModulePermissions({ tenantId: IDS.tenantA, actorUserId: IDS.ownerA, targetUserId: CASHIER, allowedModules: ["pos"] });
    await new Promise((r) => setTimeout(r, 5));
    await updateStaffModulePermissions({
      tenantId: IDS.tenantA,
      actorUserId: IDS.ownerA,
      targetUserId: CASHIER,
      allowedModules: ["pos", "customers"],
    });

    const { staff, pendingInvitations, stores } = await listTenantStaff(IDS.tenantA);
    expect(staff.map((s) => s.id).sort()).toEqual([CASHIER, DISABLED, IDS.ownerA, IDS.staffA].sort());
    expect(staff[0]).toMatchObject({ id: IDS.ownerA, tenantRole: "OWNER" });
    const cara = staff.find((s) => s.id === CASHIER)!;
    expect(cara).toMatchObject({ status: "ACTIVE", customModuleAccess: ["pos", "customers"] });
    expect(cara.stores).toMatchObject([{ storeId: IDS.storeA, role: "CASHIER", storeName: "Store A" }]);
    expect(staff.find((s) => s.id === DISABLED)).toMatchObject({ status: "DISABLED" });
    expect(pendingInvitations.map((p) => p.email)).toEqual(["live@example.com"]);
    expect(stores).toEqual([{ id: IDS.storeA, name: "Store A", code: "SA" }]);
  });

  it("a granted role takes effect at the till; owners, other tenants and unknown roles are refused", async () => {
    const before = await resolvePosContext(await token(IDS.staffA));
    expect(before.status === "ok" && before.context.canSell).toBe(false);

    const base = { tenantId: IDS.tenantA, actorUserId: IDS.ownerA, storeId: IDS.storeA };
    expect(await updateStaffRole({ ...base, targetUserId: IDS.staffA, newRole: "STAFF" })).toEqual({ status: "invalid_role" });
    expect(await updateStaffRole({ ...base, targetUserId: IDS.ownerA, newRole: "CASHIER" })).toEqual({ status: "forbidden" });
    expect(await updateStaffRole({ ...base, targetUserId: IDS.ownerB, newRole: "CASHIER" })).toEqual({ status: "forbidden" });
    expect(await updateStaffRole({ ...base, storeId: IDS.storeB, targetUserId: IDS.staffA, newRole: "CASHIER" })).toEqual({
      status: "not_found",
    });
    expect(await db.storeMembership.count({ where: { userId: IDS.staffA } })).toBe(0);

    expect(await updateStaffRole({ ...base, targetUserId: IDS.staffA, newRole: "CASHIER" })).toEqual({ status: "ok" });
    const after = await resolvePosContext(await token(IDS.staffA));
    expect(after.status === "ok" && after.context).toMatchObject({ membershipRole: "CASHIER", canSell: true });
    expect(await db.auditLog.count({ where: { action: "staff_role_updated" } })).toBe(1);
  });

  it("disabling someone ends their sessions at once; the owner can't be disabled", async () => {
    const t = await token(CASHIER);
    expect((await resolvePosContext(t)).status).toBe("ok");

    expect(await toggleStaffStatus({ tenantId: IDS.tenantA, actorUserId: IDS.ownerA, targetUserId: CASHIER, active: false })).toEqual({
      status: "ok",
    });
    expect((await resolvePosContext(t)).status).toBe("unauthorized");
    expect((await db.user.findUniqueOrThrow({ where: { id: CASHIER } })).status).toBe("DISABLED");

    await toggleStaffStatus({ tenantId: IDS.tenantA, actorUserId: IDS.ownerA, targetUserId: CASHIER, active: true });
    expect((await db.user.findUniqueOrThrow({ where: { id: CASHIER } })).status).toBe("ACTIVE");
    expect((await resolvePosContext(t)).status).toBe("unauthorized"); // the old session stays ended

    expect(await toggleStaffStatus({ tenantId: IDS.tenantA, actorUserId: IDS.ownerA, targetUserId: IDS.ownerA, active: false })).toEqual({
      status: "forbidden",
    });
    expect(await toggleStaffStatus({ tenantId: IDS.tenantB, actorUserId: IDS.ownerB, targetUserId: CASHIER, active: false })).toEqual({
      status: "forbidden",
    });
  });
});
