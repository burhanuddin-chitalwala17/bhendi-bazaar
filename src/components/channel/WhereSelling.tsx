import type { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@server/shared/routes";
import { CHANNEL_LABELS } from "@server/shared/channels";
import { LISTING_STATUS } from "@server/channels/platform-listing.types";
import { SELL_STATE, type ListingRefusalDTO, type SellPlacesDTO } from "@server/channels/sell-places.types";
import { FEED_STATE } from "@server/listing/shopfront-feed.types";
import { ListingStatusLine } from "./listing-status-line";
import { AddMarketplace } from "./AddMarketplace";
import { ExpandableLine } from "./expandable-line";
import { SELL_PLACES_COPY } from "./sell-places-copy";
import { whatToFix } from "./sell-places-view";
import { WHERE_SELLING_COPY as COPY } from "./where-selling-copy";

/**
 * "Where it's selling" on a product on sale (sale-preview P7, D7): Bhendi-Bazaar.Com, each marketplace in today's status words with its
 * add and fix, each feed. A server component: the add is the one client leaf. Replaces the "On marketplaces" heading.
 */
export function WhereSelling({
  orgId,
  productId,
  productName,
  places,
  refusals,
  details,
  team = false,
}: {
  orgId: string;
  productId: string;
  productName: string;
  /** The team acting for the shop: Add it asks for a reason. */
  team?: boolean;
  /** Null: the read failed; the section keeps the store row and the linked details only. */
  places: SellPlacesDTO | null;
  refusals: Record<string, ListingRefusalDTO>;
  /** The linked-listing rows the page has always shown, below the places. */
  details: ReactNode;
}) {
  const nothingElse = !!places && places.marketplaces.length === 0 && places.feeds.every((f) => f.state === FEED_STATE.OFF || f.state === FEED_STATE.LOCKED);
  return (
    <section aria-label={COPY.title} className="flex flex-col gap-3 rounded-card border bg-card p-4 text-card-foreground">
      <h2 className="text-base font-semibold">{COPY.title}</h2>
      <ul className="flex flex-col gap-3 text-sm">
        <li className="flex items-center justify-between gap-2">
          <span className="font-medium">{COPY.store}</span>
          <span className="text-muted-foreground">{COPY.onSale}</span>
        </li>
        {places?.marketplaces.map((m) => {
          const refusal = refusals[m.channel];
          const listing = ROUTES.org.productListing(orgId, productId, m.channel);
          // The team has no shop-portal screens to open: its links stay on its own pages, and what only the shop can do is left out.
          const back = team ? ROUTES.admin.product(productId) : ROUTES.org.product(orgId, productId);
          const started = m.status !== null && m.status.status !== LISTING_STATUS.DRAFT;
          return (
            <li key={m.channel} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{m.label}</span>
                {started && m.status ? (
                  <ListingStatusLine status={m.status} label={m.label} />
                ) : m.state === SELL_STATE.UNREAD ? (
                  <span className="text-muted-foreground">{COPY.couldntCheck(m.label)}</span>
                ) : m.state === SELL_STATE.RECONNECT ? (
                  <span className="text-warning">{SELL_PLACES_COPY.reconnect(m.label)}</span>
                ) : (
                  <span className="text-muted-foreground">{COPY.notOn(m.label)}</span>
                )}
              </div>
              {!started && m.state === SELL_STATE.UNREAD && (
                <Button asChild variant="outline" size="sm" className="min-h-10 self-start"><Link href={back}>{COPY.tryAgain}</Link></Button>
              )}
              {!started && (m.state === SELL_STATE.READY || m.state === SELL_STATE.NEEDS) && (
                <AddMarketplace orgId={orgId} productId={productId} productName={productName} place={m} team={team} />
              )}
              {!started && m.state === SELL_STATE.LOCKED && <AddMarketplace orgId={orgId} productId={productId} productName={productName} place={m} locked team={team} />}
              {!started && m.state === SELL_STATE.FAMILY && <p className="text-xs text-muted-foreground">{SELL_PLACES_COPY.family}</p>}
              {!started && m.state === SELL_STATE.NO_CATEGORY && <p className="text-xs text-muted-foreground">{SELL_PLACES_COPY.noCategory(m.label)}</p>}
              {!started && m.state === SELL_STATE.MADE_IN_HUB && <p className="text-xs text-muted-foreground">{SELL_PLACES_COPY.madeInHub(m.label)}</p>}
              {!team && m.status?.status === LISTING_STATUS.CHOOSE_PAGE && (
                <Button asChild size="sm" className="min-h-10 self-start"><Link href={ROUTES.org.newProductListing(orgId, productId, m.channel)}>{COPY.choose}</Link></Button>
              )}
              {refusal && <Refusal refusal={refusal} chatHref={team ? ROUTES.admin.productChat(productId) : ROUTES.org.productChat(orgId, productId)} listingHref={team ? null : listing} />}
              {m.status?.status === LISTING_STATUS.ATTENTION && <p className="text-xs text-muted-foreground">{COPY.stillSold}</p>}
            </li>
          );
        })}
        {places?.feeds.map((f) => {
          const name = CHANNEL_LABELS[f.channel];
          if (f.state === FEED_STATE.LOCKED) return null;
          // Turning a feed on is the shop's own connection to make.
          return (
            <li key={f.channel} className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">{name}</span>
              {f.state === FEED_STATE.INCLUDED && <span className="text-muted-foreground">{COPY.feedIncluded(name).replace(`${name}: `, "")}</span>}
              {f.state === FEED_STATE.NOT_IN_FEED && <span className="text-muted-foreground">{COPY.feedNotIn(name, f.gap ? SELL_PLACES_COPY.feedGap[f.gap] : "")}</span>}
              {f.state === FEED_STATE.OFF && team && <span className="text-muted-foreground">{COPY.feedOff}</span>}
              {f.state === FEED_STATE.OFF && !team && (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground">{COPY.feedOff}</span>
                  <Button asChild variant="outline" size="sm" className="min-h-10"><Link href={ROUTES.org.channels(orgId)}>{COPY.goToChannels}</Link></Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {nothingElse && !team && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">{COPY.connectLine}</p>
          <Button asChild variant="outline" size="sm" className="min-h-10"><Link href={ROUTES.org.channels(orgId)}>{COPY.connect}</Link></Button>
        </div>
      )}
      {details}
    </section>
  );
}

/** "Amazon says: {reason}", the fix button the reason has (a fact: the chat; none: the listing), and a team-only refusal with no fix (P7 Terminal error). */
function Refusal({ refusal, chatHref, listingHref }: { refusal: ListingRefusalDTO; chatHref: string; listingHref: string | null }) {
  const fixable = refusal.issues.some((i) => i.fact !== null);
  return (
    <div className="flex flex-col gap-2 rounded-field border border-warning/40 bg-warning/10 p-3">
      {refusal.issues.map((issue) => (
        <ExpandableLine key={issue.message} className="text-sm">{COPY.says(refusal.label, issue.message)}</ExpandableLine>
      ))}
      {fixable && <p className="text-sm text-muted-foreground">{COPY.fixAndResend(whatToFix(refusal.issues))}</p>}
      <div className="flex flex-wrap gap-2">
        {fixable && <Button asChild size="sm" className="min-h-10"><Link href={chatHref}>{COPY.fixInChat}</Link></Button>}
        {listingHref && <Button asChild variant="outline" size="sm" className="min-h-10"><Link href={listingHref}>{COPY.openListing(refusal.label)}</Link></Button>}
      </div>
    </div>
  );
}
