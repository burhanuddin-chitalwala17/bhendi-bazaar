import { toast } from "sonner";
import { OFFLINE_COPY } from "./offline-copy";

/**
 * The one IndexedDB database the device keeps its offline queues in: a draft's waiting changes and photos, and a batch's
 * photos waiting to upload, a spoken note waiting to go (bulk-photo-drop D2), and the chat's picks and unsent sets
 * (listing-chat D3), and a video waiting to upload (video-input D2). One open and one upgrade, so two stores never fight over the version.
 */
export const OFFLINE_DB = "bhendi-bazaar-drafts";
/** v1 held the queue; v2 added either the voice table or the batch tables, v3 made every table a v1 or v2 device lacks, v4 adds the chat's two, v5 the video's. */
export const OFFLINE_VERSION = 5;
export const OFFLINE_STORES = {
  queue: "queue",
  voiceNotes: "voiceNotes",
  batchPhotos: "batchPhotos",
  batchDevice: "batchDevice",
  chatPicks: "chatPicks",
  chatSets: "chatSets",
  videoUploads: "videoUploads",
} as const;

/** Makes every table the device lacks and touches none it has, so an upgrade from any version keeps what it holds. */
export function upgradeOfflineDb(db: Pick<IDBDatabase, "objectStoreNames" | "createObjectStore">): void {
  for (const name of Object.values(OFFLINE_STORES)) {
    if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
  }
}

/** An older tab holding the database open stops the upgrade; the open stays pending and goes through once it closes, so the person is told what to do. */
export function openOfflineDb(onBlocked: (message: string) => void = (message) => void toast.error(message)): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB, OFFLINE_VERSION);
    request.onblocked = () => onBlocked(OFFLINE_COPY.blocked);
    request.onupgradeneeded = () => upgradeOfflineDb(request.result);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
