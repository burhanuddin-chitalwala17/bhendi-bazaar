import { LISTING_PROBLEM } from "@server/listing/channel-readiness";
import type { NotReadyReason } from "@server/listing/channel-readiness.service";

import type { MarketplaceChannel } from "./channel-connection.types";
import { NEEDS_SHOWN, SELL_STATE, type BulkKeptDTO, type BulkPlaceDTO, type HardReason, type SellState } from "./sell-places.types";

/**
 * The rules of "Where it will sell" that need no read (sale-preview D1), so the read and `keep` cannot disagree about
 * what drops a channel. Pure.
 */

export interface PlaceFacts {
  /** The shop holds Channels (Q3). */
  plan: boolean;
  /** The connection holds (not lapsed). */
  connected: boolean;
  /** The provider can make a listing from here (`listingRules.canCreate`, Q7). */
  canCreate: boolean;
  /** The product is a member of a family. */
  inFamily: boolean;
  /** The marketplace's own type for this product's type and kind, or null. */
  category: string | null;
}

/**
 * Why a marketplace cannot take this product from here, or null. The plan comes first so a shop without Channels sees the
 * lock on every row (Q3); a lapsed connection before what the marketplace itself can do.
 */
export function hardReasonOf(facts: PlaceFacts): HardReason | null {
  if (!facts.plan) return SELL_STATE.LOCKED;
  if (!facts.connected) return SELL_STATE.RECONNECT;
  if (!facts.canCreate) return SELL_STATE.MADE_IN_HUB;
  if (facts.inFamily) return SELL_STATE.FAMILY;
  if (facts.category === null) return SELL_STATE.NO_CATEGORY;
  return null;
}

/** What a marketplace still asks, one word each, the top few and how many more (A3; ux.md P3 Long content). */
export function needsOf(reasons: readonly NotReadyReason[]): { needs: string[]; more: number } {
  const labels = [...new Set(reasons.flatMap((r) => (r.kind === LISTING_PROBLEM.NO_CATEGORY ? [] : [r.label])))];
  return { needs: labels.slice(0, NEEDS_SHOWN), more: Math.max(0, labels.length - NEEDS_SHOWN) };
}

/**
 * What a bulk Put on sale carries for one product (sale-preview D5): only the asked-for marketplaces that are `READY` for it.
 * A product that merely needs facts is not started here (the shop sends it from its listing, as ADR-0053 leaves open); it is
 * reported with that reason so B7 can say so.
 */
export function bulkKept(productId: string, asked: readonly MarketplaceChannel[], states: ReadonlyMap<MarketplaceChannel, SellState>): BulkKeptDTO {
  const kept: MarketplaceChannel[] = [];
  const dropped: BulkKeptDTO["dropped"] = [];
  for (const channel of asked) {
    const state = states.get(channel) ?? SELL_STATE.RECONNECT;
    if (state === SELL_STATE.READY) kept.push(channel);
    else dropped.push({ channel, reason: state });
  }
  return { productId, kept, dropped };
}

/** B7's count for one marketplace over every product's state on it (D5). A shop without the plan sees it locked, never hidden (Q3). */
export function bulkCount(channel: MarketplaceChannel, label: string, states: ReadonlyArray<SellState>): BulkPlaceDTO {
  const count = (pick: (s: SellState) => boolean) => states.filter(pick).length;
  const locked = states.length > 0 && states.every((s) => s === SELL_STATE.LOCKED);
  return {
    channel, label, locked,
    ready: count((s) => s === SELL_STATE.READY),
    needs: count((s) => s === SELL_STATE.NEEDS || s === SELL_STATE.UNREAD),
    unavailable: count((s) => s !== SELL_STATE.READY && s !== SELL_STATE.NEEDS && s !== SELL_STATE.UNREAD && s !== SELL_STATE.LOCKED),
  };
}

/** A channel's state once no hard reason holds: `unread` when readiness could not be read (never started, never a throw), else `needs` or `ready`. */
export function stateFromReadiness(read: boolean, asksFacts: boolean): SellState {
  if (!read) return SELL_STATE.UNREAD;
  return asksFacts ? SELL_STATE.NEEDS : SELL_STATE.READY;
}
