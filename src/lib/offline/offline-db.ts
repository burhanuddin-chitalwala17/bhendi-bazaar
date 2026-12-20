/**
 * The one IndexedDB database the device keeps its offline queues in: a draft's waiting changes and photos, and a batch's
 * photos waiting to upload (bulk-photo-drop D2). One open and one upgrade, so two stores never fight over the version.
 */
export const OFFLINE_DB = "bhendi-bazaar-drafts";
export const OFFLINE_VERSION = 2;
export const OFFLINE_STORES = { queue: "queue", batchPhotos: "batchPhotos", batchDevice: "batchDevice" } as const;

export function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB, OFFLINE_VERSION);
    request.onupgradeneeded = () => {
      for (const name of Object.values(OFFLINE_STORES)) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
