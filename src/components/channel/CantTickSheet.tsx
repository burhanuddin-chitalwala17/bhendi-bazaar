"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { ROUTES } from "@server/shared/routes";
import { SELL_STATE, type MarketplacePlaceDTO } from "@server/channels/sell-places.types";
import { AskAdminPicker } from "./ask-admin-picker";
import { CANT_TICK_COPY, SELL_PLACES_COPY } from "./sell-places-copy";
import { joinFacts } from "./sell-places-view";

/** What a tap on a feed row says (P3). */
export interface FeedNote {
  label: string;
}

interface Props {
  place: MarketplacePlaceDTO | null;
  feed: FeedNote | null;
  onClose: () => void;
  orgId: string;
  productId: string;
  productName: string;
  /** A product on sale has a listing to open; a draft has none (hld D1). */
  onSale: boolean;
  team: boolean;
  /** Where "Answer in chat" goes; the form's own tap saves first. */
  chatHref: string;
  beforeLeave?: () => Promise<unknown>;
}

/** A marketplace that can't be ticked (P4): why, and the way on. Rebuilt each time it opens; it makes no request. */
export function CantTickSheet({ place, feed, onClose, orgId, productId, productName, onSale, team, chatHref, beforeLeave }: Props) {
  const router = useRouter();
  if (feed) {
    return (
      <FormDialog open onOpenChange={(open) => !open && onClose()} title={CANT_TICK_COPY.feedTitle} description={SELL_PLACES_COPY.feedsFollow}>
        {!team && (
          <Button asChild size="lg" className="min-h-10">
            <Link href={ROUTES.org.channels(orgId)}>{SELL_PLACES_COPY.goToChannels}</Link>
          </Button>
        )}
      </FormDialog>
    );
  }
  if (!place) return null;
  const name = place.label;
  const close = (
    <Button type="button" variant="outline" size="lg" className="min-h-10" onClick={onClose}>
      {CANT_TICK_COPY.close}
    </Button>
  );
  let title: string = CANT_TICK_COPY.needsTitle(name);
  let body: string = "";
  let actions: React.ReactNode = null;
  let facts: string[] = [];
  switch (place.state) {
    case SELL_STATE.NEEDS:
      facts = place.needs;
      body = CANT_TICK_COPY.needsBody(name, joinFacts(place.needs) + (place.moreNeeds > 0 ? ` ${CANT_TICK_COPY.more(place.moreNeeds)}` : ""));
      actions = (
        <>
          <Button asChild size="lg" className="min-h-10">
            <Link
              href={chatHref}
              onClick={(event) => {
                if (!beforeLeave) return;
                event.preventDefault();
                void beforeLeave().catch(() => undefined).finally(() => router.push(chatHref));
              }}
            >
              {CANT_TICK_COPY.answerInChat}
            </Link>
          </Button>
          {onSale && !team && (
            <Button asChild variant="outline" size="lg" className="min-h-10">
              <Link href={ROUTES.org.productListing(orgId, productId, place.channel)}>{CANT_TICK_COPY.openListing}</Link>
            </Button>
          )}
        </>
      );
      break;
    case SELL_STATE.MADE_IN_HUB:
      title = CANT_TICK_COPY.hubTitle(name);
      body = CANT_TICK_COPY.hubBody(name);
      actions = (
        <Button asChild size="lg" className="min-h-10">
          <a href={CANT_TICK_COPY.hubUrl[place.channel] ?? "#"} target="_blank" rel="noopener noreferrer">{CANT_TICK_COPY.openHub}</a>
        </Button>
      );
      break;
    case SELL_STATE.NO_CATEGORY:
      title = CANT_TICK_COPY.noCategoryTitle(name);
      body = CANT_TICK_COPY.noCategoryBody(name);
      actions = <AskAdminPicker message={CANT_TICK_COPY.askMessage(name, productName)} />;
      break;
    case SELL_STATE.FAMILY:
      title = CANT_TICK_COPY.familyTitle(name);
      body = CANT_TICK_COPY.familyBody(name);
      break;
    case SELL_STATE.RECONNECT:
      title = SELL_PLACES_COPY.reconnect(name);
      actions = (
        <Button asChild size="lg" className="min-h-10">
          <Link href={ROUTES.org.channels(orgId)}>{SELL_PLACES_COPY.goToChannels}</Link>
        </Button>
      );
      break;
    default:
      return null;
  }
  return (
    <FormDialog open onOpenChange={(open) => !open && onClose()} title={title} description={body || undefined}>
      {facts.length > 1 && (
        <ul className="space-y-1 text-small text-foreground">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2 pt-2 md:flex-row-reverse">
        {actions}
        {close}
      </div>
    </FormDialog>
  );
}
