"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { FIRST_OFFER_STATE, type FirstOfferDTO } from "@server/audience/first-offer.types";
import { GROW_COPY } from "./audience-copy";
import { FirstOfferSheet } from "./first-offer-sheet";
import { useDismissed } from "./useDismissed";

/** The first offer's line (ux.md journeys 7, 8): the offer, its progress or results, and new contacts since. */
function FirstOfferLine({ orgId, offer }: { orgId: string; offer: FirstOfferDTO }) {
  const { run, eligible } = offer;
  if (run?.state === FIRST_OFFER_STATE.RUNNING) {
    return <p className="text-body tabular-nums">{GROW_COPY.progress(run.sent, run.total, run.yes, run.stop)}</p>;
  }
  const results = run && <p className="text-body tabular-nums">{GROW_COPY.done(run.yes, run.stop, run.noAnswer)}</p>;
  if (eligible === 0) {
    return run ? (
      <div className="space-y-1">
        {results}
        <p className="text-small text-muted-foreground">{GROW_COPY.allHad}</p>
      </div>
    ) : null;
  }
  return (
    <div className="space-y-2">
      {results}
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <p className="text-body">{run ? GROW_COPY.newContacts(eligible) : GROW_COPY.offerTo(eligible)}</p>
        <FirstOfferSheet orgId={orgId} offer={offer} label={GROW_COPY.send} />
      </div>
    </div>
  );
}

/** Grow your list (ux.md journey 2, audience Q23): the three ways in, until hidden; the first offer's line stays. */
export function GrowCard({ orgId, offer }: { orgId: string; offer: FirstOfferDTO }) {
  const [dismissed, dismiss] = useDismissed(`bb.grow-card.${orgId}`);
  if (dismissed) return <FirstOfferLine orgId={orgId} offer={offer} />;
  return (
    <section aria-labelledby="grow-card-title" className="space-y-3 rounded-card border border-border p-4">
      <div className="flex items-start justify-between gap-2">
        <h2 id="grow-card-title" className="text-title font-semibold">
          {GROW_COPY.title}
        </h2>
        <Button variant="ghost" shape="icon" aria-label={GROW_COPY.dismiss} onClick={dismiss}>
          <Icon name="close" />
        </Button>
      </div>
      <ul className="space-y-2 text-body">
        <li>{GROW_COPY.checkout}</li>
        <li>{offer.connected ? GROW_COPY.storeButtonOn : GROW_COPY.storeButtonOff}</li>
      </ul>
      <FirstOfferLine orgId={orgId} offer={offer} />
    </section>
  );
}
