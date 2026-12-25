import { useState, useEffect, useCallback } from "react";
import { offlineStore } from "@/client/pos/offlineStore";

/**
 * The offline catalogue cache (OFF-01): on mount, copy the store's sellable items into IndexedDB so
 * a scan still finds them when the network drops.
 *
 * Queued bills and their replay live in `useOfflineQueue.ts` (OFF-02/OFF-03), not here.
 */
export interface OfflineCatalogStatus {
  catalogSyncedAt: string | null;
  catalogItemCount: number;
  syncCatalog: () => Promise<number>;
}

export function useOfflineSync(): OfflineCatalogStatus {
  const [catalogSyncedAt, setCatalogSyncedAt] = useState<string | null>(null);
  const [catalogItemCount, setCatalogItemCount] = useState<number>(0);

  const syncCatalog = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/pos/offline-catalog");
      const data = await res.json();
      if (res.ok && data.status === "ok" && Array.isArray(data.items)) {
        await offlineStore.syncCatalog(data.items);
        setCatalogSyncedAt(data.syncedAt);
        setCatalogItemCount(data.count);
        return data.count;
      }
      return 0;
    } catch {
      return 0;
    }
  }, []);

  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    void syncCatalog();
  }, [syncCatalog]);

  return { catalogSyncedAt, catalogItemCount, syncCatalog };
}
