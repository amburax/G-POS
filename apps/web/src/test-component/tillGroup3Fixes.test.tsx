import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "./render";
import { QueuedBillsDialog } from "@/client/pos/OfflineSlip";
import { PrinterTestBench } from "@/client/hardware/PrinterTestBench";
import { TerminalManager } from "@/app/(app)/settings/terminals/TerminalManager";
import { SessionPanel } from "@/app/(app)/till/_components/SessionPanel";
import { useTill } from "@/app/(app)/till/_components/useTill";
import { stubApi, DEVICE, SESSION } from "./apiStub";

beforeEach(() => {
  window.localStorage.clear();
});

describe("Till, offline dialog & terminals Group 3 fixes", () => {
  it("QueuedBillsDialog uses scrollable viewport-safe wrapper instead of clipping vertically centered tall content", () => {
    render(
      <QueuedBillsDialog
        open={true}
        onClose={() => {}}
        bills={[]}
        online={true}
        replaying={false}
        onRetry={() => {}}
        onSendNow={() => {}}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: /offline bills/i });
    expect(dialog.className).toContain("max-h-[calc(100vh-2rem)]");
    expect(dialog.parentElement?.parentElement?.className).toContain("overflow-y-auto");
  });

  it("PrinterTestBench uses Indian Rupee icon instead of US DollarSign on Cash Drawer Kick", () => {
    render(<PrinterTestBench />);
    expect(screen.getByText(/Cash Drawer Kick/i)).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("lucide-dollar-sign");
    expect(document.body.innerHTML).toContain("lucide-indian-rupee");
  });

  it("TerminalManager collapses excess expired terminals behind details and formats Last Seen in DD MMM YYYY IST", async () => {
    const expired = Array.from({ length: 4 }, (_, i) => ({
      id: `exp-${i}`,
      name: `Old Till ${i + 1}`,
      code: `OLD-${i + 1}`,
      storeId: "s1",
      status: "PAIRING_EXPIRED",
      activeSessionId: null,
      lastSeenAt: null,
      scanSoundEnabled: true,
      showProductImages: true,
    }));
    stubApi([
      {
        path: "/api/v1/pos/devices",
        replies: [
          {
            kind: "ok",
            body: {
              devices: [
                { ...DEVICE, lastSeenAt: "2027-01-01T12:00:00.000Z" },
                ...expired,
              ],
            },
          },
        ],
      },
    ]);

    render(<TerminalManager />);
    await waitFor(() => expect(screen.getByText("Front counter")).toBeTruthy());

    expect(screen.getByText(/Expired & disabled terminals \(4\)/i)).toBeTruthy();
    expect(screen.getByText(/1 Jan 2027/i)).toBeTruthy();
  });

  it("SessionPanel collapses expired terminals when active till exists and flags open shift", () => {
    const expired = Array.from({ length: 4 }, (_, i) => ({
      ...DEVICE,
      id: `exp-${i}`,
      name: `Expired ${i}`,
      code: `EXP-${i}`,
      status: "PAIRING_EXPIRED" as const,
      activeSessionId: null,
    }));
    render(
      <SessionPanel
        devices={{
          phase: "ready",
          devices: [{ ...DEVICE, activeSessionId: "sess-1" }, ...expired],
          error: null,
        }}
        selectedDevice={DEVICE}
        onSelectDevice={() => {}}
        session={{ phase: "no_session" }}
        opening={{ phase: "ready", suggestedMinor: null, fromClosedAt: null, recordedMinor: null, saving: false, error: null }}
        onOpen={() => {}}
        onRecordOpening={() => {}}
        onClose={() => {}}
        onDismiss={() => {}}
      />,
    );

    expect(screen.getByText("Shift open")).toBeTruthy();
    expect(screen.getByText(/Inactive & expired terminals \(4\)/i)).toBeTruthy();
  });

  it("useTill does not guess between two tills when one carries an open shift (it may be a colleague's)", async () => {
    const stub = stubApi([
      {
        path: "/api/v1/pos/devices",
        replies: [
          {
            kind: "ok",
            body: {
              devices: [
                { ...DEVICE, id: "dev-idle", code: "POS-01", activeSessionId: null },
                { ...DEVICE, id: "dev-open", code: "E2E-TILL", activeSessionId: SESSION.id },
              ],
            },
          },
        ],
      },
      {
        path: "/api/v1/pos/sessions",
        replies: [{ kind: "ok", body: { session: SESSION } }],
      },
      {
        path: "/api/v1/pos/opening-cash",
        replies: [{ kind: "ok", body: { suggestedMinor: 0, recordedMinor: 50000, fromClosedAt: null } }],
      },
    ]);

    function Harness() {
      const till = useTill("user-me", true);
      return (
        <div>
          <span data-testid="selected-code">{till.selectedDevice?.code ?? "none"}</span>
          <span data-testid="session-phase">{till.session.phase}</span>
        </div>
      );
    }

    render(<Harness />);
    await waitFor(() => expect(stub.calls.some((c) => c.url.startsWith("/api/v1/pos/devices"))).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByTestId("selected-code").textContent).toBe("none");
    expect(stub.calls.some((c) => c.url.startsWith("/api/v1/pos/sessions"))).toBe(false);
  });
});
