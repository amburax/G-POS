import type { ScannedItem, CatalogItem } from "@/client/pos/types";
import type { QueuedBill, QueueStorage } from "@/client/pos/offlineQueue";

/**
 * AMBURAX Offline POS Engine.
 *
 * Implements:
 * 1. IndexedDB transactional local database (`amburax_offline_pos`)
 * 2. Product/Variant offline cache with indexed barcode and SKU queries
 * 3. Durable storage for the offline checkout queue (logic in `offlineQueue.ts`)
 */

const DB_NAME = "amburax_pos_offline_v1";
const DB_VERSION = 1;

export interface OfflineCatalogItem extends ScannedItem {
  category?: string | null;
  brand?: string | null;
}

class OfflinePosStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDB(): Promise<IDBDatabase> {
    if (typeof window === "undefined" || !window.indexedDB) {
      return Promise.reject(new Error("IndexedDB not available"));
    }
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const req = window.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (ev) => {
          const db = req.result;
          // Store 1: Products
          if (!db.objectStoreNames.contains("products")) {
            const pStore = db.createObjectStore("products", { keyPath: "variantId" });
            pStore.createIndex("barcode", "barcode", { unique: false });
            pStore.createIndex("sku", "sku", { unique: false });
          }
          // Store 2: Offline Transaction Queue
          if (!db.objectStoreNames.contains("queue")) {
            const qStore = db.createObjectStore("queue", { keyPath: "idempotencyKey" });
            qStore.createIndex("status", "status", { unique: false });
            qStore.createIndex("createdAt", "createdAt", { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return this.dbPromise;
  }

  /** Cache full catalog items into local IndexedDB */
  async syncCatalog(items: OfflineCatalogItem[]): Promise<number> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("products", "readwrite");
      const store = tx.objectStore("products");
      store.clear();
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve(items.length);
      tx.onerror = () => reject(tx.error);
    });
  }

  /** Scan item from local offline store */
  async scanOfflineBarcode(barcode: string): Promise<ScannedItem | null> {
    const db = await this.getDB();
    const clean = barcode.trim();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("products", "readonly");
      const store = tx.objectStore("products");
      const idx = store.index("barcode");
      const req = idx.get(clean);
      req.onsuccess = () => {
        if (req.result) {
          resolve(req.result as ScannedItem);
          return;
        }
        // Try SKU match
        const skuIdx = store.index("sku");
        const sReq = skuIdx.get(clean);
        sReq.onsuccess = () => resolve((sReq.result as ScannedItem) ?? null);
        sReq.onerror = () => reject(sReq.error);
      };
      req.onerror = () => reject(req.error);
    });
  }

  /** Search catalog from local offline store */
  async searchOfflineCatalog(q: string): Promise<CatalogItem[]> {
    const db = await this.getDB();
    const query = q.trim().toLowerCase();
    if (!query) return [];

    return new Promise((resolve, reject) => {
      const tx = db.transaction("products", "readonly");
      const store = tx.objectStore("products");
      const results: CatalogItem[] = [];
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const item = cursor.value as OfflineCatalogItem;
          if (
            item.productName.toLowerCase().includes(query) ||
            item.sku.toLowerCase().includes(query) ||
            (item.barcode && item.barcode.includes(query))
          ) {
            results.push(item);
          }
          if (results.length < 30) cursor.continue();
          else resolve(results);
        } else {
          resolve(results);
        }
      };
      req.onerror = () => reject(req.error);
    });
  }

  /** The queued bill under this key, if any. */
  async getQueuedBill(idempotencyKey: string): Promise<QueuedBill | undefined> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction("queue", "readonly").objectStore("queue").get(idempotencyKey);
      req.onsuccess = () => resolve((req.result as QueuedBill | undefined) ?? undefined);
      req.onerror = () => reject(req.error);
    });
  }

  /** Every queued bill: pending, failed and recently synced. */
  async getQueuedBills(): Promise<QueuedBill[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction("queue", "readonly").objectStore("queue").getAll();
      req.onsuccess = () => resolve((req.result as QueuedBill[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  }

  /** Insert or replace. Resolves only once the write is durable (transaction complete). */
  async putQueuedBill(bill: QueuedBill): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("queue", "readwrite");
      tx.objectStore("queue").put(bill);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("Queue write aborted"));
    });
  }

  async deleteQueuedBill(idempotencyKey: string): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("queue", "readwrite");
      tx.objectStore("queue").delete(idempotencyKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

export const offlineStore = new OfflinePosStore();

/** The offline checkout queue's storage in the browser: the `queue` store of this database. */
export const indexedDbQueueStorage: QueueStorage = {
  getAll: () => offlineStore.getQueuedBills(),
  get: (key) => offlineStore.getQueuedBill(key),
  put: (bill) => offlineStore.putQueuedBill(bill),
  delete: (key) => offlineStore.deleteQueuedBill(key),
};
