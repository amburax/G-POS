import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { act } from "react";
import { render, screen, waitFor, within } from "./render";
import userEvent from "@testing-library/user-event";
import { TillWorkspace } from "@/app/(app)/till/_components/TillWorkspace";
import { stubApi, readyTillRoutes, SALE, SESSION, SHIRT, type ApiStub, type StubRoute } from "./apiStub";
import { memoryQueueStorage, OFFLINE_SLIP_NOTICE } from "@/client/pos/offlineQueue";
import { configureOfflineQueue } from "@/client/pos/useOfflineQueue";

/**
 * OFF-02 / OFF-03 on the live till (/till): a bill taken while the network is down goes into the
 * offline queue with an offline slip and no bill number, and is replayed on reconnect under the
 * same idempotency key.
 */

let online = true;
let storage = memoryQueueStorage();

beforeEach(() => {
  online = true;
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  storage = memoryQueueStorage();
  configureOfflineQueue({ storage });
});

afterEach(() => {
  online = true;
  configureOfflineQueue();
});

function goOffline() {
  online = false;
  act(() => {
    window.dispatchEvent(new Event("offline"));
  });
}

function goOnline() {
  online = true;
  act(() => {
    window.dispatchEvent(new Event("online"));
  });
}

function renderTill() {
  return render(
    <TillWorkspace
      currentUserId="user-me"
      cashierName="Asha"
      roleLabel="Cashier"
      storeName="Linking Road"
      storeCode="LR-01"
      gstRegistered
    />,
  );
}

const scanField = () => screen.getByLabelText(/scan or type a barcode/i) as HTMLInputElement;
const payButton = () => screen.getByRole("button", { name: /take /i }) as HTMLButtonElement;
const salePosts = (stub: ApiStub) => stub.calls.filter((c) => c.url === "/api/v1/sales" && c.method === "POST");

function routes(saleReplies: StubRoute["replies"] = [{ kind: "ok", status: 201, body: { sale: SALE, duplicate: false } }]) {
  return readyTillRoutes([
    { path: "/api/v1/pos/scan", replies: [{ kind: "ok", body: { item: SHIRT } }] },
    { path: "/api/v1/pos/offline-catalog", replies: [{ kind: "ok", body: { items: [], count: 0, syncedAt: null } }] },
    { path: "/api/v1/sales", method: "POST", replies: saleReplies },
  ]);
}

async function billWithOneItem(stub: ApiStub) {
  renderTill();
  await waitFor(() => expect(scanField().disabled).toBe(false));
  const user = userEvent.setup();
  await user.type(scanField(), "8901234567890{Enter}");
  await waitFor(() => expect(stub.countFor("/api/v1/pos/scan")).toBe(1));
  await screen.findByLabelText(/^quantity of Cotton Shirt$/i);
  return user;
}

describe("taking a bill while offline", () => {
  it("keeps a cash bill on the till, hands over an offline slip, and invents no bill number", async () => {
    const stub = stubApi(routes());
    const user = await billWithOneItem(stub);
    goOffline();
    await screen.findByText(/offline\. bills are kept on this till/i);

    await user.click(payButton());

    const slip = await screen.findByTestId("offline-slip");
    expect(slip.textContent).toContain(OFFLINE_SLIP_NOTICE);
    expect(slip.textContent).not.toMatch(/bill\s+B-/i);
    expect(screen.queryByText(/sale complete/i)).toBeNull();
    // Nothing was sent: the browser said there was no network.
    expect(salePosts(stub)).toHaveLength(0);

    const [queued] = storage.dump();
    expect(queued?.status).toBe("pending");
    expect(queued?.request.idempotencyKey).toMatch(/^bill-/);
    expect(queued?.request.payment).toEqual({ method: "CASH" });
    expect(queued?.request.posSessionId).toBe(SESSION.id);
    expect(queued?.slip.totalMinor).toBe(10000);
    expect(queued?.sale).toBeNull();

    // The indicator counts it.
    expect((await screen.findByRole("button", { name: /offline bills: 1 queued/i })).textContent).toMatch(/1 queued/);

    // F9 starts the next bill, with a new key.
    await user.keyboard("{F9}");
    await waitFor(() => expect(screen.queryByTestId("offline-slip")).toBeNull());
  });

  it("refuses card offline and needs the UPI reference, with the reason on screen", async () => {
    const stub = stubApi(routes());
    const user = await billWithOneItem(stub);
    goOffline();

    await user.click(screen.getByRole("button", { name: /^card$/i }));
    expect(await screen.findByText(/card payments need the internet/i)).toBeTruthy();
    expect(payButton().disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: /^upi$/i }));
    expect(await screen.findByText(/offline upi needs the reference/i)).toBeTruthy();
    expect(payButton().disabled).toBe(true);

    await user.type(screen.getByPlaceholderText(/transaction reference/i), "UTR998877");
    await waitFor(() => expect(payButton().disabled).toBe(false));
    await user.click(payButton());

    await screen.findByTestId("offline-slip");
    expect(storage.dump()[0]?.request.payment).toEqual({ method: "UPI", reference: "UTR998877" });
    expect(salePosts(stub)).toHaveLength(0);
  });

  it("queues a cash bill when the sale request gets no answer, after retrying under the same key", async () => {
    const stub = stubApi(routes([{ kind: "offline" }]));
    const user = await billWithOneItem(stub);

    await user.click(payButton());

    await screen.findByTestId("offline-slip", {}, { timeout: 5000 });
    expect(screen.queryByText(/sale not confirmed/i)).toBeNull();
    const posts = salePosts(stub);
    expect(posts.length).toBeGreaterThanOrEqual(1);
    expect(posts.length).toBeLessThanOrEqual(3);
    const key = (posts[0]!.body as { idempotencyKey: string }).idempotencyKey;
    for (const post of posts) expect((post.body as { idempotencyKey: string }).idempotencyKey).toBe(key);
    expect(storage.dump()[0]?.idempotencyKey).toBe(key);
  });
});

describe("reconnecting", () => {
  it("replays the queued bill with the same key and offers the real bill for reprint", async () => {
    const stub = stubApi(routes([{ kind: "ok", status: 201, body: { sale: { ...SALE, billNumber: "B-0042" }, duplicate: false } }]));
    const user = await billWithOneItem(stub);
    goOffline();
    await screen.findByText(/offline\. bills are kept on this till/i);
    await user.click(payButton());
    await screen.findByTestId("offline-slip");
    const key = storage.dump()[0]!.idempotencyKey;

    goOnline();

    await waitFor(() => expect(storage.dump()[0]?.status).toBe("synced"));
    const posts = salePosts(stub);
    expect(posts).toHaveLength(1);
    expect((posts[0]!.body as { idempotencyKey: string }).idempotencyKey).toBe(key);
    expect(storage.dump()[0]?.sale?.billNumber).toBe("B-0042");

    await user.click(await screen.findByRole("button", { name: /offline bills: 0 queued/i }));
    const dialog = await screen.findByRole("dialog", { name: /offline bills/i });
    const reprint = within(dialog).getByRole("link", { name: /reprint bill B-0042/i }) as HTMLAnchorElement;
    expect(reprint.getAttribute("href")).toBe(`/sales/${SALE.id}`);
  });

  it("keeps a refused bill in the queue with the reason, and Retry sends it again", async () => {
    const stub = stubApi(
      routes([
        { kind: "error", status: 409, code: "inactive_variant", message: "One of the items is no longer for sale." },
        { kind: "ok", status: 200, body: { sale: SALE, duplicate: false } },
      ]),
    );
    const user = await billWithOneItem(stub);
    goOffline();
    await screen.findByText(/offline\. bills are kept on this till/i);
    await user.click(payButton());
    await screen.findByTestId("offline-slip");

    goOnline();
    await waitFor(() => expect(storage.dump()[0]?.status).toBe("failed"));

    await user.click(await screen.findByRole("button", { name: /1 refused/i }));
    const dialog = await screen.findByRole("dialog", { name: /offline bills/i });
    expect(within(dialog).getByText(/refused by the server/i)).toBeTruthy();
    expect(within(dialog).getByText(/no longer for sale/i)).toBeTruthy();

    await user.click(within(dialog).getByRole("button", { name: /^retry$/i }));
    await waitFor(() => expect(storage.dump()[0]?.status).toBe("synced"));
    const posts = salePosts(stub);
    expect(posts).toHaveLength(2);
    expect(posts[1]!.body).toEqual(posts[0]!.body);
  });
});
