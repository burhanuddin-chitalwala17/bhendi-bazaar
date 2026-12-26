/**
 * The video waiting to go up, on the phone (video-input D2, Q8): the smaller file and where its upload had got to, so an app
 * closed at 40% picks up where it stopped. IndexedDB, because `localStorage` holds no `Blob`. One per user and product, since
 * a product has one read at a time (D1). A refused or missing store loses the file, never the screen.
 */
import { OFFLINE_STORES, openOfflineDb } from "./offline-db";

export interface WaitingVideo {
  key: string;
  userId: string;
  productId: string;
  blob: Blob;
  mime: string;
  durationMs: number;
  showToBuyers: boolean;
  /** The tap's own id: a resume replays it, a new tap mints another (D3). */
  askId: string;
  /** Set once the server holds a read for it. */
  readId?: string;
  savedAt: number;
}

/**
 * A Cancel taken with no connection (video-input D3): the file is gone from the phone at once, but the read it made is still on the
 * server, so the phone remembers to cancel it. Its own key, so a new video on the same product never overwrites it.
 */
export interface OwedCancel {
  key: string;
  owed: true;
  userId: string;
  productId: string;
  readId: string;
  orgId: string;
  team: boolean;
  savedAt: number;
}

export type StoredVideoRow = WaitingVideo | OwedCancel;

export interface VideoBackend {
  get(key: string): Promise<WaitingVideo | undefined>;
  put(key: string, value: StoredVideoRow): Promise<void>;
  delete(key: string): Promise<void>;
  all(): Promise<StoredVideoRow[]>;
}

const isOwed = (row: StoredVideoRow): row is OwedCancel => "owed" in row;

/** The file is gone from the phone after a week (D2). */
export const VIDEO_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export const waitingVideoKey = (userId: string, productId: string) => `${userId}|${productId}`;
export const owedCancelKey = (userId: string, productId: string, readId: string) => `cancel|${userId}|${productId}|${readId}`;

export function memoryVideoBackend(): VideoBackend {
  const rows = new Map<string, StoredVideoRow>();
  return {
    get: async (key) => rows.get(key) as WaitingVideo | undefined,
    put: async (key, value) => void rows.set(key, value),
    delete: async (key) => void rows.delete(key),
    all: async () => [...rows.values()],
  };
}

export function browserVideoBackend(): VideoBackend | null {
  if (typeof indexedDB === "undefined") return null;
  const run = async <T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await openOfflineDb();
    try {
      return await new Promise<T>((resolve, reject) => {
        const request = act(db.transaction(OFFLINE_STORES.videoUploads, mode).objectStore(OFFLINE_STORES.videoUploads));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  };
  return {
    get: (key) => run("readonly", (store) => store.get(key) as IDBRequest<WaitingVideo | undefined>),
    put: async (key, value) => void (await run("readwrite", (store) => store.put(value, key))),
    delete: async (key) => void (await run("readwrite", (store) => store.delete(key))),
    all: () => run("readonly", (store) => store.getAll() as IDBRequest<StoredVideoRow[]>),
  };
}

/**
 * Every call first drops what is not this user's or is older than a week: an expired session runs no sign-out, and a
 * video must not sit on a shared phone (as voice-input's notes).
 */
export function createVideoStore(backend: VideoBackend | null, now: () => number = Date.now) {
  let chain: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
    const next = chain.then(work, work);
    chain = next.catch(() => undefined);
    return next;
  };
  const sweepFor = async (userId: string) => {
    try {
      for (const held of (await backend?.all()) ?? []) if (held.userId !== userId || now() - held.savedAt > VIDEO_KEEP_MS) await backend?.delete(held.key);
    } catch {
      // A refused store holds nothing to keep.
    }
  };
  const guarded = <T>(userId: string, fallback: T, work: () => Promise<T>) =>
    exclusive(async () => {
      if (!backend || !userId) return fallback;
      await sweepFor(userId);
      try {
        return await work();
      } catch {
        return fallback;
      }
    });

  return {
    get: (userId: string, productId: string) => guarded<WaitingVideo | undefined>(userId, undefined, async () => backend!.get(waitingVideoKey(userId, productId))),
    put: (video: Omit<WaitingVideo, "key" | "savedAt">) =>
      guarded(video.userId, undefined, async () => {
        const key = waitingVideoKey(video.userId, video.productId);
        await backend!.put(key, { ...video, key, savedAt: now() });
      }),
    patch: (userId: string, productId: string, change: Partial<Pick<WaitingVideo, "readId" | "askId">>) =>
      guarded(userId, undefined, async () => {
        const key = waitingVideoKey(userId, productId);
        const held = await backend!.get(key);
        if (held) await backend!.put(key, { ...held, ...change });
      }),
    delete: (userId: string, productId: string) => guarded(userId, undefined, async () => backend!.delete(waitingVideoKey(userId, productId))),
    /** Remember to cancel this read once the server can be reached (D3). */
    oweCancel: (cancel: Omit<OwedCancel, "key" | "owed" | "savedAt">) =>
      guarded(cancel.userId, undefined, async () => {
        const key = owedCancelKey(cancel.userId, cancel.productId, cancel.readId);
        await backend!.put(key, { ...cancel, key, owed: true, savedAt: now() });
      }),
    /** The cancels this person's phone still owes the server; the sweep has already dropped anyone else's and the stale. */
    owedCancels: (userId: string) => guarded<OwedCancel[]>(userId, [], async () => ((await backend!.all()).filter(isOwed) as OwedCancel[]).filter((row) => row.userId === userId)),
    settleCancel: (userId: string, productId: string, readId: string) => guarded(userId, undefined, async () => backend!.delete(owedCancelKey(userId, productId, readId))),
    /** Everything held, whoever's: sign-out (`clearOfflineStores`). */
    clearAll: () =>
      exclusive(async () => {
        try {
          for (const held of (await backend?.all()) ?? []) await backend?.delete(held.key);
        } catch {
          // As above.
        }
      }),
  };
}
export type VideoStore = ReturnType<typeof createVideoStore>;
