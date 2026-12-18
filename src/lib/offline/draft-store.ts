/**
 * The device's queue for a draft (listing-drafts D17): the changes a save has not taken and the photographs
 * waiting to upload, held in IndexedDB because `localStorage` holds no `Blob` and about 5 MB. Keyed by draft id;
 * a product with no draft yet waits under `new:<orgId>` and is moved onto its id when the first save makes one.
 * No package: the browser's own API, wrapped so a refused or missing store loses the queue, never the form.
 */

export interface WaitingPhoto {
  id: string;
  file: Blob;
  name: string;
  type: string;
  slot: string | null;
}

export type DraftChanges = Record<string, unknown>;

export interface DraftQueue {
  changes: DraftChanges;
  photos: WaitingPhoto[];
  /** A conflict's words, kept across the remount a conflict met in the tab that made the draft needs (ux.md S2 Refused). */
  notice?: string;
}

/** The three calls the store needs, so a test and a refused browser both stand in for IndexedDB. */
export interface DraftBackend {
  get(key: string): Promise<DraftQueue | undefined>;
  put(key: string, value: DraftQueue): Promise<void>;
  delete(key: string): Promise<void>;
}

const EMPTY = (): DraftQueue => ({ changes: {}, photos: [] });

export const waitingKey = (orgId: string) => `new:${orgId}`;

export function memoryBackend(): DraftBackend {
  const rows = new Map<string, DraftQueue>();
  return {
    get: async (key) => rows.get(key),
    put: async (key, value) => void rows.set(key, value),
    delete: async (key) => void rows.delete(key),
  };
}

const DB_NAME = "bhendi-bazaar-drafts";
const TABLE = "queue";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** IndexedDB, or null where the browser has none (a server render, a private window that refuses it). */
export function browserBackend(): DraftBackend | null {
  if (typeof indexedDB === "undefined") return null;
  const run = async <T>(mode: IDBTransactionMode, act: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const request = act(db.transaction(TABLE, mode).objectStore(TABLE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  };
  return {
    get: (key) => run("readonly", (table) => table.get(key) as IDBRequest<DraftQueue | undefined>),
    put: async (key, value) => void (await run("readwrite", (table) => table.put(value, key))),
    delete: async (key) => void (await run("readwrite", (table) => table.delete(key))),
  };
}

export function createDraftStore(backend: DraftBackend | null) {
  /** One writer at a time per store, so two read-modify-writes in one tick cannot lose each other's change. */
  let chain: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
    const next = chain.then(work, work);
    chain = next.catch(() => undefined);
    return next;
  };
  const read = async (id: string): Promise<DraftQueue> => {
    try {
      const held = await backend?.get(id);
      return held ? { changes: held.changes ?? {}, photos: held.photos ?? [], ...(held.notice ? { notice: held.notice } : {}) } : EMPTY();
    } catch {
      return EMPTY();
    }
  };
  const write = async (id: string, queue: DraftQueue) => {
    try {
      if (!backend) return;
      if (Object.keys(queue.changes).length === 0 && queue.photos.length === 0 && !queue.notice) await backend.delete(id);
      else await backend.put(id, queue);
    } catch {
      // A full or refused store loses the queue, never the form.
    }
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  return {
    load: (id: string) => exclusive(() => read(id)),
    /** Later words win: each field is the newest value typed. */
    setChanges: (id: string, changes: DraftChanges) =>
      exclusive(async () => {
        const held = await read(id);
        await write(id, { ...held, changes: { ...held.changes, ...changes } });
      }),
    /** A save took these values; a field typed again since stays queued. */
    clearChanges: (id: string, taken: DraftChanges) =>
      exclusive(async () => {
        const held = await read(id);
        const changes = Object.fromEntries(Object.entries(held.changes).filter(([field, value]) => !(field in taken && same(taken[field], value))));
        await write(id, { ...held, changes });
      }),
    addPhotos: (id: string, photos: WaitingPhoto[]) =>
      exclusive(async () => {
        const held = await read(id);
        await write(id, { ...held, photos: [...held.photos, ...photos] });
      }),
    removePhoto: (id: string, photoId: string) =>
      exclusive(async () => {
        const held = await read(id);
        await write(id, { ...held, photos: held.photos.filter((photo) => photo.id !== photoId) });
      }),
    /** What waited for a draft that did not exist yet now waits under the id it was given. */
    move: (from: string, to: string) =>
      exclusive(async () => {
        const [source, target] = [await read(from), await read(to)];
        await write(to, { changes: { ...target.changes, ...source.changes }, photos: [...target.photos, ...source.photos] });
        await write(from, EMPTY());
      }),
    setNotice: (id: string, notice: string | undefined) =>
      exclusive(async () => {
        const held = await read(id);
        await write(id, { changes: held.changes, photos: held.photos, ...(notice ? { notice } : {}) });
      }),
    clear: (id: string) => exclusive(() => write(id, EMPTY())),
  };
}

export type DraftStore = ReturnType<typeof createDraftStore>;
