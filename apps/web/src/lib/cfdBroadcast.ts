/**
 * Customer-Facing Display (CFD) Broadcast Channel.
 *
 * Allows a second local screen or browser tab to mirror the active POS cart
 * in real time and show dynamic UPI QR or bill completion state without
 * blocking the cashier terminal.
 */

export type CfdEvent =
  | {
      type: "CART_UPDATE";
      payload: {
        itemCount: number;
        items: { name: string; quantity: number; priceMinor: number }[];
        subtotalMinor: number;
        discountMinor: number;
        totalMinor: number;
        customerName?: string;
      };
    }
  | {
      type: "SHOW_UPI_QR";
      payload: {
        totalMinor: number;
        upiUri: string;
        billNumber: string;
      };
    }
  | {
      type: "SALE_COMPLETED";
      payload: {
        billNumber: string;
        totalPaidMinor: number;
        customerName?: string;
      };
    }
  | {
      type: "IDLE";
    };

const CHANNEL_NAME = "amburax_cfd_sync";

export function broadcastCfdEvent(event: CfdEvent): void {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage(event);
    channel.close();
  } catch {
    // Ignore restricted/private context BroadcastChannel errors
  }
}

export function subscribeCfdEvents(onEvent: (event: CfdEvent) => void): () => void {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
    return () => {};
  }
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (msg) => {
      if (msg.data && typeof msg.data.type === "string") {
        onEvent(msg.data as CfdEvent);
      }
    };
    return () => channel.close();
  } catch {
    return () => {};
  }
}
