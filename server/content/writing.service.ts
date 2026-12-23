import { writingRepository, type WritingRow } from "@server/content/writing.repository";
import type { ListingSuggestion } from "@server/content/writing/writing.types";

/** What other domains may ask of the ledger; the rows themselves stay in content (ADR-0003). */
export const writingService = {
  /** Of these ids, the ones that are a usable reply (DONE or PARTLY_DROPPED) for this shop's product. */
  async settledAmong(ids: readonly string[], orgId: string, productId: string): Promise<Set<string>> {
    return await writingRepository.settledAmong(ids, orgId, `product:${productId}`);
  },

  /** The stored replies of these rows, this shop's own and usable ones only (ai-listing-assist D17). */
  async repliesOf(ids: readonly string[], orgId: string): Promise<Map<string, ListingSuggestion>> {
    return ids.length === 0 ? new Map() : await writingRepository.repliesAmong(ids, orgId);
  },

  /** One of this shop's rows, as it stands: a replayed ask reads its result here. Null for another shop's. */
  async ownRow(id: string, orgId: string): Promise<WritingRow | null> {
    const row = await writingRepository.findById(id);
    return row && row.orgId === orgId ? row : null;
  },

  /** A used video read's row filed under its product, so the suggestion it holds can be marked on the draft (video-input D6). */
  async adoptForProduct(id: string, orgId: string, productId: string): Promise<boolean> {
    return await writingRepository.adoptBySubject(id, orgId, `product:${productId}`);
  },

  /** The words a used read said, dropped from the ledger beside the product's suggestion (video-input D6). */
  async clearTranscript(id: string): Promise<void> {
    await writingRepository.clearTranscript(id);
  },

  /** The attempt number the next call of this purpose on this subject takes (bulk-photo-drop D7). */
  async nextAttempt(orgId: string, subjectKey: string, purpose: string): Promise<number> {
    return (await writingRepository.countFor(orgId, subjectKey, purpose)) + 1;
  },

  /** The usable reply stored under an idempotency key, for this shop only (listing-chat D3: an origin is derived from it). */
  async usableReplyByKey(key: string, orgId: string): Promise<unknown | null> {
    return await writingRepository.usableReplyByKey(key, orgId);
  },
};
