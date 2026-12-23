import { browserVoiceBackend, createVoiceStore } from "./draft-store";
import { browserVideoBackend, createVideoStore } from "./video-store";

/** How long sign-out waits for the phone's store before going on. */
const CLEAR_WAIT_MS = 1_500;

/**
 * Everything personal the device keeps for offline work, emptied at sign-out so a voice or a video does not sit on a shared phone
 * (voice-input D3, Q11). The drafts' typing queue stays: it is the shop's own work, kept for them, not a recording of a person.
 * Never throws: signing out must not wait on a refused store.
 */
export async function clearOfflineStores(): Promise<void> {
  try {
    // A store that hangs must not hold sign-out: give it a moment, then go on.
    await Promise.race([Promise.all([createVoiceStore(browserVoiceBackend()).clearAll(), createVideoStore(browserVideoBackend()).clearAll()]), new Promise<void>((resolve) => setTimeout(resolve, CLEAR_WAIT_MS))]);
  } catch {
    // A browser with no IndexedDB has nothing to clear.
  }
}
