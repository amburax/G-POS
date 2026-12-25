import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act } from "react";
import { render, screen, waitFor, within } from "./render";
import userEvent from "@testing-library/user-event";
import { PosTerminal } from "@/app/(app)/pos/PosTerminal";
import { stubApi, SHIRT, type ApiStub } from "./apiStub";
import { memoryQueueStorage, OFFLINE_SLIP_NOTICE } from "@/client/pos/offlineQueue";
import { configureOfflineQueue } from "@/client/pos/useOfflineQueue";

/** OFF-02 on the /pos screen: the same offline queue, the same slip, the same refusals. */

let online = true;
let storage = memoryQueueStorage();

beforeEach(() => {
  online = true;
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  storage = memoryQueueStorage();
  configureOfflineQueue({ storage });
  // jsdom has no matchMedia; "New bill" asks it whether the pointer is coarse before refocusing.
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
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

const SCANNED = { ...SHIRT, taxTreatment: "TAXABLE", imageUrl: null };

async function cartWithShirt(): Promise<{ stub: ApiStub; user: ReturnType<typeof userEvent.setup> }> {
  const stub = stubApi([
    { path: "/api/v1/catalog/search", replies: [{ kind: "ok", body: { results: [] } }] },
    { path: "/api/v1/catalog/facets", replies: [{ kind: "ok", body: { categories: [], brands: [], sizes: [], colours: [] } }] },
    { path: "/api/v1/pos/scan", replies: [{ kind: "ok", body: { item: SCANNED } }] },
    { path: "/api/v1/sales", method: "POST", replies: [{ kind: "offline" }] },
  ]);
  render(<PosTerminal storeName="Linking Road" storeCode="LR-01" cashierName="Asha" gstRegistered />);
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/^search products$/i), "8901234567890{Enter}");
  await waitFor(() =>
    expect(screen.queryAllByRole("button", { name: /^remove cotton shirt from cart$/i })).toHaveLength(1),
  );
  return { stub, user };
}

const completeButton = () => document.getElementById("complete-sale-btn") as HTMLButtonElement;
const salePosts = (stub: ApiStub) => stub.calls.filter((c) => c.url === "/api/v1/sales" && c.method === "POST");

describe("the POS screen offline", () => {
  it("keeps a cash bill on the device and shows the offline slip, with no bill number", async () => {
    const { stub, user } = await cartWithShirt();
    goOffline();

    await user.click(completeButton());

    const dialog = await screen.findByRole("dialog", { name: /bill saved offline/i });
    expect(dialog.textContent).toContain(OFFLINE_SLIP_NOTICE);
    expect(salePosts(stub)).toHaveLength(0);
    const [bill] = storage.dump();
    expect(bill?.status).toBe("pending");
    expect(bill?.request.payment?.method).toBe("CASH");
    expect(bill?.request.lines[0]).toMatchObject({ variantId: SHIRT.variantId, quantity: 1 });
    expect(bill?.sale).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: /^new bill$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /bill saved offline/i })).toBeNull());
  });

  it("refuses a card payment offline with the reason, and queues nothing", async () => {
    const { stub, user } = await cartWithShirt();
    goOffline();

    await user.click(screen.getByRole("button", { name: /^card$/i }));
    await user.click(completeButton());

    const alert = await screen.findByText(/card payments need the internet/i);
    expect(alert).toBeTruthy();
    expect(storage.dump()).toHaveLength(0);
    expect(salePosts(stub)).toHaveLength(0);
  });

  it("queues the bill when the sale request gets no answer while the browser thinks it is online", async () => {
    const { stub, user } = await cartWithShirt();

    await user.click(completeButton());

    await screen.findByRole("dialog", { name: /bill saved offline/i });
    const posts = salePosts(stub);
    expect(posts).toHaveLength(1);
    expect(storage.dump()[0]?.idempotencyKey).toBe((posts[0]!.body as { idempotencyKey: string }).idempotencyKey);
  });
});
