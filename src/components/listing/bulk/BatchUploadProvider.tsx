"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useOnline } from "@/hooks/core/useOnline";
import { browserBatchBackend, createBatchStore, type BatchStore } from "@/lib/offline/batch-store";
import { useBatchUpload, type BatchUploads } from "./useBatchUpload";

const UploadsContext = createContext<BatchUploads | null>(null);

/**
 * Holds the batch's upload queue for the whole org portal (bulk-photo-drop D2), so leaving the batch screen for another page
 * does not stop it. A store may be given for a test; otherwise it is the device's own IndexedDB.
 */
export function BatchUploadProvider({ orgId, orgCode, store, children }: { orgId: string; orgCode: string; store?: BatchStore; children: ReactNode }) {
  const own = useMemo(() => store ?? createBatchStore(browserBatchBackend()), [store]);
  const online = useOnline();
  const uploads = useBatchUpload({ orgId, orgCode, online, store: own });
  return <UploadsContext.Provider value={uploads}>{children}</UploadsContext.Provider>;
}

/** The batch uploads, or null outside the org portal (a test, the team's view). */
export const useBatchUploads = (): BatchUploads | null => useContext(UploadsContext);
