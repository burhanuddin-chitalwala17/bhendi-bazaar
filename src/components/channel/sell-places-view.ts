import type { MarketplaceChannel } from "@server/channels/channel-connection.types";
import { SELL_STATE, type MarketplacePlaceDTO, type SellPlacesDTO } from "@server/channels/sell-places.types";
import { FEED_STATE } from "@server/listing/shopfront-feed.types";
import { READY_CARD_COPY } from "./sell-places-copy";

/** What the ticks start as and what a tap does to them: the marketplaces that are ready, minus the ones the shop unticked (P3, A5). */
export function tickedOf(places: SellPlacesDTO | null, unticked: ReadonlySet<MarketplaceChannel>): MarketplaceChannel[] {
  return (places?.marketplaces ?? []).filter((m) => m.state === SELL_STATE.READY && !unticked.has(m.channel)).map((m) => m.channel);
}

/** The names the primary button says it sends to: "Bhendi-Bazaar.Com", "… and Amazon", "… and 2 more" (P5). */
export function whereOf(places: SellPlacesDTO | null, ticked: readonly MarketplaceChannel[]): string {
  const names = (places?.marketplaces ?? []).filter((m) => ticked.includes(m.channel)).map((m) => m.label);
  if (names.length === 0) return READY_CARD_COPY.whereStore;
  if (names.length === 1) return READY_CARD_COPY.whereAnd(names[0]);
  return READY_CARD_COPY.whereMore(names.length);
}

/** The first marketplace that still asks for facts: the card's optional hint (P1 First use). Never a hard reason. */
export function firstAsking(places: SellPlacesDTO | null): MarketplacePlaceDTO | null {
  return (places?.marketplaces ?? []).find((m) => m.state === SELL_STATE.NEEDS && m.needs.length > 0) ?? null;
}

/** "a barcode and the brand": the facts a row names, with "+n more" kept for the caller. */
export function joinFacts(facts: readonly string[]): string {
  if (facts.length <= 1) return facts.join("");
  return `${facts.slice(0, -1).join(", ")} and ${facts[facts.length - 1]}`;
}

/** Feeds worth a row: those on in the shop's settings (included, or left out with a reason). Off and locked feeds are the product page's (P7). */
export const shownFeeds = (places: SellPlacesDTO) => places.feeds.filter((f) => f.state === FEED_STATE.INCLUDED || f.state === FEED_STATE.NOT_IN_FEED);

/** "care instructions and fabric": the facts a refusal's issues name, in words, for "Fix {what}, and we'll send it again." Facts only; none: empty. */
export function whatToFix(issues: ReadonlyArray<{ fact: string | null }>): string {
  const words = [...new Set(issues.flatMap((i) => (i.fact ? [i.fact.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()] : [])))];
  return joinFacts(words);
}
