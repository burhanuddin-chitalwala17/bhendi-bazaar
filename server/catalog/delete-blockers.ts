/** What blocks a product's deletion, in the order the owning org would find useful. */
export type DeleteBlockers = {
  orderItems: number;
  promotionTargets: number;
  biddingEvents: number;
  channelListings: number;
};

const BLOCKER_NOUNS: Array<[keyof DeleteBlockers, string, string]> = [
  ["orderItems", "order", "orders"],
  ["promotionTargets", "promotion", "promotions"],
  ["biddingEvents", "bidding event", "bidding events"],
  ["channelListings", "marketplace listing", "marketplace listings"],
];

/**
 * Pure, exported for tests: the sentence a refused delete is reported with, or null
 * when nothing blocks it.
 *
 * It names the counts because "this has been ordered" leaves the org guessing
 * whether one abandoned basket or a year of trade is in the way.
 */
export function describeDeleteBlockers(counts: DeleteBlockers): string | null {
  const parts = BLOCKER_NOUNS.filter(([key]) => counts[key] > 0).map(
    ([key, one, many]) => `${counts[key]} ${counts[key] === 1 ? one : many}`
  );
  if (!parts.length) return null;
  const list =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  const total = BLOCKER_NOUNS.reduce((sum, [key]) => sum + counts[key], 0);
  const [verb, record] = total === 1 ? ["refers", "that record"] : ["refer", "those records"];
  return `This product cannot be deleted — ${list} still ${verb} to it, and deleting it would break ${record}. Archive it instead to take it off the storefront.`;
}
