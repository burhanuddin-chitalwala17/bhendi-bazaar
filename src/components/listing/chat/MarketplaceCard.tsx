"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useDelayedFlag } from "@/hooks/core/useDelayedFlag";
import { ROUTES } from "@server/shared/routes";
import { LockedAction } from "@/components/subscriptions/locked-action";
import { FEATURE } from "@/components/subscriptions/features";
import { useShopPlan } from "@/components/subscriptions/plan-context";
import { holds } from "@server/subscriptions/feature-access.types";
import type { ChatLanguage } from "@server/listing/chat/chat.types";
import type { ListingQuestion } from "@server/listing/listing-questions.types";
import { CHANNEL_LABELS } from "@server/shared/channels";
import { MARKET_COPY } from "./chat-copy";
import { DEVICE_SENTENCE, sentenceFor } from "./chat-sentences-copy";
import { askerNames, askersOf, byMarketplace, factsOfQuestions, joinNames } from "./chat-market";
import type { MarketSaved, useMarketSend } from "./useMarketSend";
import { AnswerCard } from "./AnswerCard";
import type { AnswerCard as AnswerCardState } from "./useAnswerCard";

interface Props {
  card: AnswerCardState;
  language: ChatLanguage;
  onSale: boolean;
  /** The minimum is met and the product is a draft: the marketplaces' questions follow the ready line as optional (C8 First use). */
  ready: boolean;
  /** The marketplaces whose questions were just saved, for the line that follows (C8 Success). */
  saved: MarketSaved | null;
  /** What C8 sends to and the refusal it reads after a send (sale-preview D6). */
  send: ReturnType<typeof useMarketSend>;
  orgId: string;
  productId: string | null;
  team: boolean;
  /** Gives each card's Other box its microphone (voice-input V1). */
  voice?: ComponentProps<typeof AnswerCard>["voice"];
}

/**
 * "For the marketplaces" (listing-chat C8, R9): optional questions only a connected marketplace asks, in the same one-at-a-time
 * card. On a draft they are saved and ticked when the shop puts it on sale (Q13); on a product on sale **Save and send to
 * {marketplace}** saves and starts that marketplace, and a marketplace's refusal opens this card on its fact (sale-preview D6).
 */
export function MarketplaceCard({ card, language, onSale, ready, saved, send, orgId, productId, team, voice }: Props) {
  const [asking, setAsking] = useState(false);
  const [later, setLater] = useState(false);
  const { features } = useShopPlan();
  const walk = card.walk.walk;
  const groups = byMarketplace(walk);

  const sent = saved?.sent ?? null;
  const savedWords = sent
    ? sent.failed ? sentenceFor(DEVICE_SENTENCE.MARKET_SEND_FAILED, language, { marketplace: sent.label }) : sent.started ? sentenceFor(DEVICE_SENTENCE.MARKET_SENDING, language, { marketplace: sent.label }) : null
    : !onSale && saved && saved.names.length > 0 ? sentenceFor(DEVICE_SENTENCE.MARKET_SAVED_DRAFT, language, { marketplace: joinNames(saved.names) }) : null;
  const savedLine = savedWords && <p role="status" className="rounded-card bg-muted px-3 py-2 text-body text-foreground">{savedWords}</p>;
  const to = onSale ? send.channelFor(walk) : undefined;
  const toLabel = to ? CHANNEL_LABELS[to as keyof typeof CHANNEL_LABELS] : null;
  const slow = useDelayedFlag(card.saving, 3000);

  // A marketplace turned it down: the card opens on the question that answers each reason, or the listing screen opens (D6).
  const refusal = send.refusal && send.refusal.issues.length > 0 && (
    <div role="status" className="space-y-2 rounded-card border border-warning/40 bg-warning/10 p-3">
      {send.refusal.issues.map((issue) => {
        const at = issue.fact ? walk.findIndex((q) => q.key === issue.fact) : -1;
        return (
          <div key={issue.message} className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 break-words text-body text-foreground">{sentenceFor(DEVICE_SENTENCE.MARKET_TURNED_DOWN, language, { marketplace: send.refusal!.label, reason: issue.message.replace(/\.$/, "") })}</p>
            {at >= 0 ? (
              <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => { setAsking(true); card.walk.go(at); }}>{MARKET_COPY.answer}</Button>
            ) : !team && productId ? (
              <Button asChild variant="outline" size="sm" className="min-h-10"><Link href={ROUTES.org.productListing(orgId, productId, send.refusal!.channel)}>{MARKET_COPY.openListing}</Link></Button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
  if (walk.length === 0 || (!onSale && !ready)) return savedLine || refusal ? <div className="space-y-3">{savedLine}{refusal}</div> : null;

  const open = onSale || asking;
  const lines: ReactNode[] = onSale
    ? [sentenceFor(DEVICE_SENTENCE.MARKET_ON_SALE, language, { marketplaces: joinNames(groups.map((g) => g.label)), n: walk.length })]
    : groups.map((g) => sentenceFor(DEVICE_SENTENCE.MARKET_OPTIONAL, language, { marketplace: g.label, facts: factsOfQuestions(g.questions) }));
  const locked = !holds(features, FEATURE.CHANNELS);

  return (
    <div className="space-y-3">
      {savedLine}
      {refusal}
      {!(later && !open) && lines.map((line, i) => <p key={i} className="rounded-card bg-muted px-3 py-2 text-body text-foreground">{line}</p>)}
      {open && !locked && onSale && send.unread && <p className="text-small text-muted-foreground">{sentenceFor(DEVICE_SENTENCE.MARKET_UNREAD, language)}</p>}
      {open && !locked && toLabel && <p className="text-small text-muted-foreground">{sentenceFor(DEVICE_SENTENCE.MARKET_READY, language, { marketplace: toLabel })}</p>}
      {locked && <p className="text-small text-muted-foreground">{MARKET_COPY.plan}</p>}
      {!open && !later && (
        <div className="flex flex-wrap gap-2">
          {locked ? (
            <LockedAction feature={FEATURE.CHANNELS} label={MARKET_COPY.seePlans} variant="outline" size="sm" className="min-h-10">
              <span />
            </LockedAction>
          ) : (
            <Button type="button" className="min-h-10" onClick={() => setAsking(true)}>{MARKET_COPY.answerNow}</Button>
          )}
          <Button type="button" variant="outline" className="min-h-10" onClick={() => setLater(true)}>{MARKET_COPY.later}</Button>
        </div>
      )}
      {open && !locked && (
        <AnswerCard
          card={card}
          onSale={onSale}
          voice={voice}
          lead={MARKET_COPY.title}
          saveLabel={toLabel ? (slow ? MARKET_COPY.sending : MARKET_COPY.saveAndSend(toLabel)) : undefined}
          titleOf={(q: ListingQuestion) => (
            <>
              {q.label}
              <span className="block text-small font-normal text-muted-foreground">{MARKET_COPY.askedBy(askerNames(askersOf(q)) || CHANNEL_LABELS.store)}</span>
            </>
          )}
        />
      )}
    </div>
  );
}
