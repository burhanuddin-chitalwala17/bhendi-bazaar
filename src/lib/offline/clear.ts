import { browserVoiceBackend, createVoiceStore } from "./draft-store";

/**
 * Everything personal the device keeps for offline work, emptied at sign-out so a voice does not sit on a shared phone
 * (voice-input D3, Q11). The drafts' typing queue stays: it is the shop's own work, kept for them, not a recording of a person.
 * Never throws: signing out must not wait on a refused store.
 */
export async function clearOfflineStores(): Promise<void> {
  try {
    await createVoiceStore(browserVoiceBackend()).clearAll();
  } catch {
    // A browser with no IndexedDB has nothing to clear.
  }
}
