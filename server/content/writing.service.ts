import { writingRepository } from "@server/content/writing.repository";

/** What other domains may ask of the ledger; the rows themselves stay in content (ADR-0003). */
export const writingService = {
  /** Of these ids, the ones that are a usable reply (DONE or PARTLY_DROPPED) for this shop's product. */
  async settledAmong(ids: readonly string[], orgId: string, productId: string): Promise<Set<string>> {
    return await writingRepository.settledAmong(ids, orgId, `product:${productId}`);
  },
};
