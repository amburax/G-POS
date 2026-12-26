import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "./render";
import userEvent from "@testing-library/user-event";
import { stubApi } from "./apiStub";
import { QueuedBillsList } from "@/client/pos/OfflineSlip";
import { QueuedCloseGuard } from "@/client/pos/QueuedCloseGuard";
import { memoryQueueStorage, newQueuedBill, type OfflineSlip, type QueuedBill } from "@/client/pos/offlineQueue";
import { approveRefusedBill, configureOfflineQueue, fetchApprovers } from "@/client/pos/useOfflineQueue";

/**
 * Owner D-13 and D-14 on screen: a bill refused for a changed price is sent at the price paid on a
 * manager's PIN, and a shift close shows the queued-bills guard with an approver and PIN.
 */

const SLIP: OfflineSlip = {
  storeName: "Linking Road",
  storeCode: "LR-01",
  cashierName: "Asha",
  customerName: null,
  lines: [{ name: "Cotton Shirt", quantity: 1, unitPriceMinor: 10000, lineTotalMinor: 10000 }],
  subtotalMinor: 9524,
  taxMinor: 476,
  discountMinor: 0,
  totalMinor: 10000,
  payments: [{ method: "CASH", amountMinor: 10000, reference: null }],
};

function refusedBill(): QueuedBill {
  const bill = newQueuedBill(
    { idempotencyKey: "bill-cafe0001", lines: [{ variantId: "v1", quantity: 1, unitPriceMinor: 10000 }], payment: { method: "CASH" } },
    SLIP,
    1_000,
  );
  return { ...bill, status: "failed", attempts: 1, lastError: { code: "price_mismatch", message: "An item's price changed while the bill was open.", status: 409 } };
}

const APPROVERS = { path: "/api/v1/pos/approvers", replies: [{ kind: "ok" as const, body: { approvers: [{ id: "u-mgr", name: "Meera" }] } }] };

afterEach(() => {
  configureOfflineQueue();
  vi.unstubAllGlobals();
});

describe("refused offline bill (D-13)", () => {
  let storage = memoryQueueStorage();
  beforeEach(() => {
    storage = memoryQueueStorage([refusedBill()]);
  });

  it("is sent at the price paid once a manager types their PIN, and the PIN is not kept", async () => {
    const stub = stubApi([
      APPROVERS,
      {
        path: "/api/v1/sales",
        method: "POST",
        replies: [{ kind: "ok", status: 201, body: { sale: { id: "s1", billNumber: "LR-0042", totalMinor: 10000, completedAt: "2026-12-26T10:00:00.000Z" }, duplicate: false } }],
      },
    ]);
    configureOfflineQueue({ storage });
    const user = userEvent.setup();
    render(
      <QueuedBillsList
        bills={await storage.getAll()}
        online
        replaying={false}
        onRetry={() => {}}
        onSendNow={() => {}}
        onApprove={approveRefusedBill}
        loadApprovers={fetchApprovers}
      />,
    );

    await user.click(screen.getByRole("button", { name: /manager approves price paid/i }));
    await screen.findByRole("option", { name: "Meera" });
    const send = screen.getByRole("button", { name: /approve and send/i }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    await user.type(screen.getByLabelText(/approver pin/i), "2468");
    await user.click(send);

    await waitFor(async () => expect((await storage.getAll())[0]!.status).toBe("synced"));
    const post = stub.calls.find((c) => c.url === "/api/v1/sales");
    expect(post?.body).toMatchObject({ idempotencyKey: "bill-cafe0001", priceApproval: { approverUserId: "u-mgr", pin: "2468" } });
    expect(JSON.stringify(storage.dump())).not.toContain("2468");
  });

  it("is not offered for a refusal a manager can't override", async () => {
    stubApi([APPROVERS]);
    const bill = { ...refusedBill(), lastError: { code: "invalid_session", message: "That shift is closed.", status: 409 } };
    render(<QueuedBillsList bills={[bill]} online replaying={false} onRetry={() => {}} onSendNow={() => {}} onApprove={approveRefusedBill} loadApprovers={fetchApprovers} />);
    expect(screen.queryByRole("button", { name: /manager approves price paid/i })).toBeNull();
  });
});

describe("shift close with bills queued (D-14)", () => {
  it("says how many bills are unsent and hands back the approval once a PIN is typed", async () => {
    stubApi([APPROVERS]);
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<QueuedCloseGuard unsent={2} onChange={onChange} />);
    expect(screen.getByRole("alert").textContent).toContain("2 offline bills on this till have not been sent yet");
    await screen.findByRole("option", { name: "Meera" });
    await user.type(screen.getByLabelText(/manager pin/i), "2468");
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ approverUserId: "u-mgr", pin: "2468" }));
  });

  it("shows nothing when the till holds no unsent bills", () => {
    render(<QueuedCloseGuard unsent={0} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
