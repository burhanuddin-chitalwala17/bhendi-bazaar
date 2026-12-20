/**
 * The device's copy of a batch's photos until each is confirmed on the server (bulk-photo-drop D2, H1): the shrunk bytes,
 * keyed by batch and `clientKey`, so an app closed at photo 12 resumes at 13. IndexedDB, because `localStorage` holds
 * no `Blob` and about 5 MB. A refused or missing store loses the queue, never the screen.
 */
import { OFFLINE_STORES, openOfflineDb } from "./offline-db";

export interface StoredBatchPhoto {
  orgId: string;
  batchId: string;
  clientKey: string;
  file: Blob;
  name: string;
  type: string;
  hash: string | null;
}

/** What the store needs of IndexedDB, so a test and a refused browser both stand in for it. */
export interface BatchBackend {
  all(): Promise<StoredBatchPhoto[]>;
  put(photo: StoredBatchPhoto): Promise<void>;
  delete(batchId: string, clientKey: string): Promise<void>;
  /** The batches this device began uploading, so a photo the server waits for and this device lacks is told from another device's. */
  devices(): Promise<string[]>;
  markDevice(batchId: string): Promise<void>;
  unmarkDevice(batchId: string): Promise<void>;
}

const keyOf = (batchId: string, clientKey: string) => `${batchId}:${clientKey}`;

export function memoryBatchBackend(): BatchBackend {
  const rows = new Map<string, StoredBatchPhoto>();
  const here = new Set<string>();
  return {
    devices: async () => [...here],
    markDevice: async (batchId) => void here.add(batchId),
    unmarkDevice: async (batchId) => void here.delete(batchId),
    all: async () => [...rows.values()],
    put: async (photo) => void rows.set(keyOf(photo.batchId, photo.clientKey), photo),
    delete: async (batchId, clientKey) => void rows.delete(keyOf(batchId, clientKey)),
  };
}

/** IndexedDB, or null where the browser has none (a server render, a private window that refuses it). */
export function browserBatchBackend(): BatchBackend | null {
  if (typeof indexedDB === "undefined") return null;
  const runOn = async <T>(table: string, mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await openOfflineDb();
    try {
      return await new Promise<T>((resolve, reject) => {
        const request = act(db.transaction(table, mode).objectStore(table));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  };
  const run = <T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>) => runOn(OFFLINE_STORES.batchPhotos, mode, act);
  const device = OFFLINE_STORES.batchDevice;
  return {
    devices: () => runOn(device, "readonly", (store) => store.getAllKeys() as IDBRequest<string[]>),
    markDevice: async (batchId) => void (await runOn(device, "readwrite", (store) => store.put(true, batchId))),
    unmarkDevice: async (batchId) => void (await runOn(device, "readwrite", (store) => store.delete(batchId))),
    all: () => run("readonly", (store) => store.getAll() as IDBRequest<StoredBatchPhoto[]>),
    put: async (photo) => void (await run("readwrite", (store) => store.put(photo, keyOf(photo.batchId, photo.clientKey)))),
    delete: async (batchId, clientKey) => void (await run("readwrite", (store) => store.delete(keyOf(batchId, clientKey)))),
  };
}

export function createBatchStore(backend: BatchBackend | null) {
  const read = async (): Promise<StoredBatchPhoto[]> => {
    try {
      return (await backend?.all()) ?? [];
    } catch {
      return [];
    }
  };
  return {
    /** What this device still holds for one batch. */
    list: async (batchId: string) => (await read()).filter((photo) => photo.batchId === batchId),
    /** The batches this device holds photos for. */
    batchIds: async (orgId: string) => [...new Set((await read()).filter((photo) => photo.orgId === orgId).map((photo) => photo.batchId))],
    /** The batches this device began uploading. */
    hereIds: async (): Promise<string[]> => {
      try {
        return (await backend?.devices()) ?? [];
      } catch {
        return [];
      }
    },
    /** Whether this device began uploading the batch. */
    beganHere: async (batchId: string) => {
      try {
        return ((await backend?.devices()) ?? []).includes(batchId);
      } catch {
        return false;
      }
    },
    markHere: async (batchId: string) => {
      try {
        await backend?.markDevice(batchId);
      } catch {
        // Without the marker a lost photo reads as another device's: still read-only, still honest.
      }
    },
    putAll: async (photos: StoredBatchPhoto[]) => {
      for (const photo of photos) {
        try {
          await backend?.put(photo);
        } catch {
          // A full store loses the resume, never the upload in hand.
        }
      }
    },
    remove: async (batchId: string, clientKey: string) => {
      try {
        await backend?.delete(batchId, clientKey);
      } catch {
        // Nothing to give back if the store refuses.
      }
    },
    clear: async (batchId: string) => {
      for (const photo of await read()) if (photo.batchId === batchId) await backend?.delete(batchId, photo.clientKey).catch(() => undefined);
      await backend?.unmarkDevice(batchId).catch(() => undefined);
    },
  };
}

export type BatchStore = ReturnType<typeof createBatchStore>;
