"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Icon } from "@/components/ui/icon";
import { LockedSheet } from "@/components/subscriptions/locked-sheet";
import { useShopPlan } from "@/components/subscriptions/plan-context";
import { FEATURE } from "@/components/subscriptions/features";
import { ROUTES } from "@server/shared/routes";
import { CHANNEL_LABELS } from "@server/shared/channels";
import type { MarketplaceChannel } from "@server/channels/channel-connection.types";
import { SELL_STATE, type MarketplacePlaceDTO } from "@server/channels/sell-places.types";
import { FEED_STATE } from "@server/listing/shopfront-feed.types";
import { CantTickSheet, type FeedNote } from "./CantTickSheet";
import { SELL_PLACES_COPY } from "./sell-places-copy";
import { joinFacts, shownFeeds } from "./sell-places-view";
import type { SellPlaces as SellPlacesState } from "./useSellPlaces";
import type { TickedChannels } from "./useTickedChannels";

interface Props {
  state: SellPlacesState;
  ticks: TickedChannels;
  orgId: string;
  productId: string;
  productName: string;
  onSale: boolean;
  team: boolean;
  /** "Answer in chat": the form saves, then goes. */
  chatHref: string;
  /** A product already on sale: ready rows are shown, not ticked; adding a marketplace later is its page's (P7). */
  readOnly?: boolean;
  /** Everything typed is saved before the shop leaves for the chat. */
  beforeLeave?: () => Promise<unknown>;
}

const ROW = "h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left";

/** "Where it will sell" (P3): Bhendi-Bazaar.Com always, each marketplace with its state, each feed the shop has on. A row that can't be ticked opens P4. */
export function SellPlaces({ state, ticks, orgId, productId, productName, onSale, team, chatHref, readOnly = false, beforeLeave }: Props) {
  const { places, loading, failed, retry } = state;
  const { shop } = useShopPlan();
  const [open, setOpen] = useState<MarketplacePlaceDTO | null>(null);
  const [feed, setFeed] = useState<FeedNote | null>(null);
  const [locked, setLocked] = useState(false);

  const feeds = places ? shownFeeds(places) : [];
  const nothingElse = !!places && places.marketplaces.length === 0 && feeds.length === 0;

  return (
    <section aria-label={SELL_PLACES_COPY.title} className="space-y-2 rounded-card border border-border bg-card p-4">
      <h3 className="text-title font-semibold text-foreground">{SELL_PLACES_COPY.title}</h3>
      <ul className="space-y-1" aria-label={SELL_PLACES_COPY.listLabel}>
        <li className="flex items-center justify-between gap-2 py-2 text-body text-foreground">
          <span>{SELL_PLACES_COPY.store}</span>
          <span className="text-small text-muted-foreground">{SELL_PLACES_COPY.always}</span>
        </li>
        {!places && loading && <li className="py-2 text-small text-muted-foreground" role="status">{SELL_PLACES_COPY.checking}</li>}
        {!places && failed && (
          <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-small text-destructive" role="alert">
            <span>{SELL_PLACES_COPY.loadFailed}</span>
            <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={retry}>{SELL_PLACES_COPY.tryAgain}</Button>
          </li>
        )}
        {places?.marketplaces.map((m) => (
          <li key={m.channel}>
            <MarketplaceRow readOnly={readOnly} place={m} ticked={ticks.ticked.includes(m.channel)} onToggle={ticks.toggle} onOpen={() => (m.state === SELL_STATE.LOCKED ? setLocked(true) : setOpen(m))} onRetry={retry} />
          </li>
        ))}
        {feeds.map((f) => {
          const name = CHANNEL_LABELS[f.channel];
          const text = f.state === FEED_STATE.INCLUDED ? SELL_PLACES_COPY.feedIncluded(name) : SELL_PLACES_COPY.feedNotIn(name, f.gap ? SELL_PLACES_COPY.feedGap[f.gap] : "");
          return (
            <li key={f.channel}>
              <Button type="button" variant="ghost" className={ROW} onClick={() => setFeed({ label: text })}>{text}</Button>
            </li>
          );
        })}
      </ul>
      {nothingElse && !team && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-small text-muted-foreground">{SELL_PLACES_COPY.connectLine}</p>
          <Button asChild variant="outline" size="sm" className="min-h-10">
            <Link href={ROUTES.org.channels(orgId)}>{SELL_PLACES_COPY.connect}</Link>
          </Button>
        </div>
      )}
      <CantTickSheet place={open} feed={feed} onClose={() => (setOpen(null), setFeed(null))} orgId={orgId} productId={productId} productName={productName} onSale={onSale} team={team} chatHref={chatHref} beforeLeave={beforeLeave} />
      <LockedSheet feature={FEATURE.CHANNELS} shop={shop} open={locked} onOpenChange={setLocked} />
    </section>
  );
}

function MarketplaceRow({ place, ticked, onToggle, onOpen, onRetry, readOnly }: { readOnly: boolean; place: MarketplacePlaceDTO; ticked: boolean; onToggle: (channel: MarketplaceChannel) => void; onOpen: () => void; onRetry: () => void }) {
  const name = place.label;
  if (place.state === SELL_STATE.READY && readOnly) {
    return (
      <div className="flex items-center justify-between gap-2 py-2 text-body text-foreground">
        <span>{name}</span>
        <span className="text-small text-muted-foreground">{SELL_PLACES_COPY.ready}</span>
      </div>
    );
  }
  if (place.state === SELL_STATE.READY) {
    return <Checkbox label={name} description={SELL_PLACES_COPY.ready} checked={ticked} onChange={() => onToggle(place.channel)} />;
  }
  if (place.state === SELL_STATE.UNREAD) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-small text-foreground">
        <span>{SELL_PLACES_COPY.unread(name)}</span>
        <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={onRetry}>{SELL_PLACES_COPY.tryAgain}</Button>
      </div>
    );
  }
  const say = {
    [SELL_STATE.NEEDS]: SELL_PLACES_COPY.needs(joinFacts(place.needs), place.moreNeeds),
    [SELL_STATE.NO_CATEGORY]: SELL_PLACES_COPY.noCategory(name),
    [SELL_STATE.FAMILY]: SELL_PLACES_COPY.family,
    [SELL_STATE.MADE_IN_HUB]: SELL_PLACES_COPY.madeInHub(name),
    [SELL_STATE.RECONNECT]: SELL_PLACES_COPY.reconnect(name),
    [SELL_STATE.LOCKED]: "",
  } as const;
  return (
    <Button type="button" variant="ghost" className={ROW} onClick={onOpen}>
      {place.state === SELL_STATE.LOCKED && <Icon name="lock" size="xs" />}
      <span className="min-w-0">
        <span className="block font-medium text-foreground">{name}</span>
        {say[place.state] && <span className="block text-small text-muted-foreground">{say[place.state]}</span>}
      </span>
    </Button>
  );
}
