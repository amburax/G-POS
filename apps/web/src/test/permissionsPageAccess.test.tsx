import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * STF-02: the role permissions screen (settings/security/permissions) shows the whole team, their
 * emails and roles, and pending invitations. Its actions are owner-only; the page must be too, as
 * the Staff screen already is.
 */

const resolveSession = vi.fn();
const listTenantStaff = vi.fn();

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "token" }) }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/server/identity/session", () => ({ resolveSession }));
vi.mock("@/server/identity/staffPermissionsService", () => ({ listTenantStaff }));
vi.mock("@/app/(app)/settings/security/permissions/PermissionsClient", () => ({
  PermissionsClient: (p: { staff: unknown[]; pendingInvitations: unknown[] }) => (
    <div>
      team:{p.staff.length} invites:{p.pendingInvitations.length}
    </div>
  ),
}));
vi.mock("@/app/(app)/settings/security/SecurityNav", () => ({ SecurityNav: () => <nav /> }));
vi.mock("@/app/(app)/_components/ui", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  PageHeader: (p: { title: string }) => <h1>{p.title}</h1>,
}));

const { default: PermissionsPage } = await import("@/app/(app)/settings/security/permissions/page");

const session = (tenantRole: "OWNER" | "STAFF") => ({ tenantId: "t1", userId: "u1", user: { tenantRole } });

beforeEach(() => {
  vi.clearAllMocks();
  listTenantStaff.mockResolvedValue({
    staff: [{ id: "u1" }, { id: "u2" }],
    pendingInvitations: [{ id: "i1" }],
    stores: [],
  });
});

describe("role permissions page access", () => {
  it("shows the owner the team and pending invitations", async () => {
    resolveSession.mockResolvedValue(session("OWNER"));
    const html = renderToStaticMarkup(await PermissionsPage());
    expect(listTenantStaff).toHaveBeenCalledWith("t1");
    expect(html).toContain("team:2 invites:1");
  });

  it("does not load or show the team to staff", async () => {
    resolveSession.mockResolvedValue(session("STAFF"));
    const html = renderToStaticMarkup(await PermissionsPage());
    expect(listTenantStaff).not.toHaveBeenCalled();
    expect(html).not.toContain("team:");
    expect(html).toContain('role="alert"');
  });

  it("sends someone without a session to sign in", async () => {
    resolveSession.mockResolvedValue(null);
    await expect(PermissionsPage()).rejects.toThrow("REDIRECT /auth/login");
  });
});
