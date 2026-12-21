/**
 * The device's queue for a draft (listing-drafts D17): the changes a save has not taken and the photographs
 * waiting to upload, held in IndexedDB because `localStorage` holds no `Blob` and about 5 MB. Keyed by draft id;
 * a product with no draft yet waits under `new:<orgId>` and is moved onto its id when the first save makes one.
 * No package: the browser's own API, wrapped so a refused or missing store loses the queue, never the form.
 */
import type { ChatSetInput } from "@server/listing/chat/chat.types";
import { OFFLINE_STORES, openOfflineDb } from "./offline-db";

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

const TABLE = OFFLINE_STORES.queue;
const open = openOfflineDb;
/** A spoken note waiting to go (voice-input D3): the voice table of the same device database. */
const VOICE_TABLE = OFFLINE_STORES.voiceNotes;

async function runOn<T>(table: string, mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = act(db.transaction(table, mode).objectStore(table));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

/** IndexedDB, or null where the browser has none (a server render, a private window that refuses it). */
export function browserBackend(): DraftBackend | null {
  if (typeof indexedDB === "undefined") return null;
  const run = <T>(mode: IDBTransactionMode, act: (table: IDBObjectStore) => IDBRequest<T>) => runOn(TABLE, mode, act);
  return {
    get: (key) => run("readonly", (table) => table.get(key) as IDBRequest<DraftQueue | undefined>),
    put: async (key, value) => void (await run("readwrite", (table) => table.put(value, key))),
    delete: async (key) => void (await run("readwrite", (table) => table.delete(key))),
  };
}

/** A recording kept on the phone until its words arrive (voice-input D3, Q11, Q14). */
export interface WaitingNote {
  key: string;
  userId: string;
  productId: string;
  box: string;
  factKey: string | null;
  blob: Blob;
  mime: string;
  durationMs: number;
  savedAt: number;
  /** Set once the server holds a note for it: a reopened page asks after it rather than making a second one. */
  noteId?: string;
  /** Its signed link and when it dies, so a recording whose upload was cut off can be put again. */
  uploadUrl?: string;
  contentType?: string;
  linkUntil?: number;
  /** The server said it could not write it out for a passing reason: shown as Try again, never sent by itself. */
  failed?: boolean;
}

export interface VoiceBackend {
  get(key: string): Promise<WaitingNote | undefined>;
  put(key: string, value: WaitingNote): Promise<void>;
  delete(key: string): Promise<void>;
  all(): Promise<WaitingNote[]>;
}

export function memoryVoiceBackend(): VoiceBackend {
  const rows = new Map<string, WaitingNote>();
  return {
    get: async (key) => rows.get(key),
    put: async (key, value) => void rows.set(key, value),
    delete: async (key) => void rows.delete(key),
    all: async () => [...rows.values()],
  };
}

export function browserVoiceBackend(): VoiceBackend | null {
  if (typeof indexedDB === "undefined") return null;
  const run = <T>(mode: IDBTransactionMode, act: (table: IDBObjectStore) => IDBRequest<T>) => runOn(VOICE_TABLE, mode, act);
  return {
    get: (key) => run("readonly", (table) => table.get(key) as IDBRequest<WaitingNote | undefined>),
    put: async (key, value) => void (await run("readwrite", (table) => table.put(value, key))),
    delete: async (key) => void (await run("readwrite", (table) => table.delete(key))),
    all: () => run("readonly", (table) => table.getAll() as IDBRequest<WaitingNote[]>),
  };
}

/** A note not sent in a week is gone from the phone (Q11). */
export const VOICE_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export const waitingNoteKey = (userId: string, productId: string, box: string, factKey: string | null) => `${userId}|${productId}|${box}|${factKey ?? ""}`;

/**
 * The phone's spoken notes, one per user, product and box. Every read first drops what is not this user's or is older than a
 * week, because an expired session runs no sign-out and a voice must not sit on a shared phone (voice-input D3, Q11).
 */
export function createVoiceStore(backend: VoiceBackend | null, now: () => number = Date.now) {
  let chain: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
    const next = chain.then(work, work);
    chain = next.catch(() => undefined);
    return next;
  };
  const sweepFor = async (userId: string) => {
    try {
      for (const held of (await backend?.all()) ?? []) if (held.userId !== userId || now() - held.savedAt > VOICE_KEEP_MS) await backend?.delete(held.key);
    } catch {
      // A refused store holds nothing to keep.
    }
  };
  /** Runs the work after a sweep for this user; a refused store is no store. */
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
    get: (userId: string, productId: string, box: string, factKey: string | null) => guarded<WaitingNote | undefined>(userId, undefined, async () => backend!.get(waitingNoteKey(userId, productId, box, factKey))),
    put: (note: Omit<WaitingNote, "key" | "savedAt">) =>
      guarded(note.userId, undefined, async () => {
        const key = waitingNoteKey(note.userId, note.productId, note.box, note.factKey);
        await backend!.put(key, { ...note, key, savedAt: now() });
      }),
    patch: (userId: string, productId: string, box: string, factKey: string | null, change: Partial<Pick<WaitingNote, "noteId" | "uploadUrl" | "contentType" | "linkUntil" | "failed">>) =>
      guarded(userId, undefined, async () => {
        const key = waitingNoteKey(userId, productId, box, factKey);
        const held = await backend!.get(key);
        if (held) await backend!.put(key, { ...held, ...change });
      }),
    delete: (userId: string, productId: string, box: string, factKey: string | null) => guarded(userId, undefined, async () => backend!.delete(waitingNoteKey(userId, productId, box, factKey))),
    /** A note made before its product had an id now waits under the id it was given. */
    move: (userId: string, from: string, to: string) =>
      guarded(userId, undefined, async () => {
        for (const held of await backend!.all()) {
          if (held.userId !== userId || held.productId !== from) continue;
          const key = waitingNoteKey(userId, to, held.box, held.factKey);
          await backend!.put(key, { ...held, key, productId: to });
          await backend!.delete(held.key);
        }
      }),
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

export type VoiceStore = ReturnType<typeof createVoiceStore>;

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

/** One card's picks held on the phone until Save answers (listing-chat D3, Q14). */
export interface CardWork {
  answers: Record<string, string | number | boolean>;
  skipped: string[];
  notSure: string[];
  /** The read that produced an answer the shop confirmed: sent as that answer's source, never believed without the server's check (D3). */
  asks?: Record<string, string>;
  /** "Not sure" from an earlier saved card: never asked again here (C4 Partial). */
  muted: string[];
  /** Made once for the card's Save and kept until it lands, so a lost reply is resent and replayed, never saved twice. */
  setId?: string;
  /** The questions the walk last showed, so a return can say which the form answered meanwhile (C10 Stale). */
  seen?: string[];
}

/** A set that has not been taken yet: sent in order, each rebased on the version the one before returned (D3, C9). */
export interface QueuedSet {
  key: string;
  productId: string;
  input: Omit<ChatSetInput, "seenVersion">;
  /** What the product was when the set was made: a draft put on sale meanwhile asks Send or Discard. */
  wasOnSale: boolean;
  at: number;
}

export interface ChatBackend<T> {
  get(key: string): Promise<T | undefined>;
  put(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  all(): Promise<Array<{ key: string; value: T }>>;
}

export function memoryChatBackend<T>(): ChatBackend<T> {
  const rows = new Map<string, T>();
  return {
    get: async (key) => rows.get(key),
    put: async (key, value) => void rows.set(key, value),
    delete: async (key) => void rows.delete(key),
    all: async () => [...rows.entries()].map(([key, value]) => ({ key, value })),
  };
}

function browserChatBackend<T>(table: string): ChatBackend<T> | null {
  if (typeof indexedDB === "undefined") return null;
  const run = <R>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<R>) => runOn(table, mode, act);
  return {
    get: (key) => run("readonly", (store) => store.get(key) as IDBRequest<T | undefined>),
    put: async (key, value) => void (await run("readwrite", (store) => store.put(value, key))),
    delete: async (key) => void (await run("readwrite", (store) => store.delete(key))),
    all: async () => {
      const [keys, values] = await Promise.all([run("readonly", (store) => store.getAllKeys()), run("readonly", (store) => store.getAll() as IDBRequest<T[]>)]);
      return keys.map((key, i) => ({ key: String(key), value: values[i] }));
    },
  };
}
export const browserPicksBackend = () => browserChatBackend<CardWork>(OFFLINE_STORES.chatPicks);
export const browserSetsBackend = () => browserChatBackend<QueuedSet>(OFFLINE_STORES.chatSets);

const EMPTY_WORK = (): CardWork => ({ answers: {}, skipped: [], notSure: [], muted: [] });
const picksKey = (productKey: string, cardKey: string) => `${productKey}|${cardKey}`;
const setKey = (productKey: string, setId: string) => `${productKey}|${setId}`;

/**
 * The chat's own device state: a card's picks, and the sets waiting to go. A refused or missing store loses what it held,
 * never the chat (as the draft store); every call is one writer at a time.
 */
export function createChatStore(picks: ChatBackend<CardWork> | null, sets: ChatBackend<QueuedSet> | null) {
  let chain: Promise<unknown> = Promise.resolve();
  const exclusive = <T>(work: () => Promise<T>): Promise<T> => {
    const next = chain.then(work, work);
    chain = next.catch(() => undefined);
    return next;
  };
  const safe = async <T>(fallback: T, work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } catch {
      return fallback;
    }
  };
  return {
    loadPicks: (productKey: string, cardKey: string) =>
      exclusive(() => safe(EMPTY_WORK(), async () => {
        const held = await picks?.get(picksKey(productKey, cardKey));
        return held ? { ...EMPTY_WORK(), ...held } : EMPTY_WORK();
      })),
    savePicks: (productKey: string, cardKey: string, work: CardWork) =>
      exclusive(() => safe(undefined, async () => {
        const empty = Object.keys(work.answers).length === 0 && work.skipped.length === 0 && work.notSure.length === 0 && work.muted.length === 0 && !work.setId && !work.asks && !work.seen;
        if (empty) await picks?.delete(picksKey(productKey, cardKey));
        else await picks?.put(picksKey(productKey, cardKey), work);
      })),
    queue: (productKey: string, set: Omit<QueuedSet, "key">) =>
      exclusive(() => safe(undefined, async () => void (await sets?.put(setKey(productKey, set.input.setId), { ...set, key: setKey(productKey, set.input.setId) })))),
    /** In the order they were made. */
    queued: (productKey: string) =>
      exclusive(() => safe<QueuedSet[]>([], async () => ((await sets?.all()) ?? []).map((row) => row.value).filter((set) => set.key.startsWith(`${productKey}|`)).sort((a, b) => a.at - b.at))),
    unqueue: (productKey: string, setId: string) => exclusive(() => safe(undefined, async () => void (await sets?.delete(setKey(productKey, setId))))),
  };
}
export type ChatStore = ReturnType<typeof createChatStore>;
