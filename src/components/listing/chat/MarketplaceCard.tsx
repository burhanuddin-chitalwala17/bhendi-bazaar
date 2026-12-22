"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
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
import { AnswerCard } from "./AnswerCard";
import type { AnswerCard as AnswerCardState } from "./useAnswerCard";

interface Props {
  card: AnswerCardState;
  language: ChatLanguage;
  onSale: boolean;
  /** The minimum is met and the product is a draft: the marketplaces' questions follow the ready line as optional (C8 First use). */
  ready: boolean;
  /** The marketplaces whose questions were just saved, for the line that follows (C8 Success). */
  saved: readonly string[] | null;
  /** Gives each card's Other box its microphone (voice-input V1). */
  voice?: ComponentProps<typeof AnswerCard>["voice"];
}

/**
 * "For the marketplaces" (listing-chat C8, R9): optional questions only a connected marketplace asks, in the same one-at-a-time
 * card. On a draft they are saved and ticked when the shop puts it on sale (Q13); on a product on sale they are saved with the
 * interim words of ux.md's "Changes after sign-off", because sending is sale-preview's (Q17).
 */
export function MarketplaceCard({ card, language, onSale, ready, saved, voice }: Props) {
  const [asking, setAsking] = useState(false);
  const [later, setLater] = useState(false);
  const { features } = useShopPlan();
  const walk = card.walk.walk;
  const groups = byMarketplace(walk);

  const savedLine = saved && saved.length > 0 && (
    <p role="status" className="rounded-card bg-muted px-3 py-2 text-body text-foreground">
      {sentenceFor(onSale ? DEVICE_SENTENCE.MARKET_SAVED_INTERIM : DEVICE_SENTENCE.MARKET_SAVED_DRAFT, language, { marketplace: joinNames(saved) })}
    </p>
  );
  if (walk.length === 0 || (!onSale && !ready)) return savedLine || null;

  const open = onSale || asking;
  const lines: ReactNode[] = onSale
    ? [sentenceFor(DEVICE_SENTENCE.MARKET_ON_SALE, language, { marketplaces: joinNames(groups.map((g) => g.label)), n: walk.length })]
    : groups.map((g) => sentenceFor(DEVICE_SENTENCE.MARKET_OPTIONAL, language, { marketplace: g.label, facts: factsOfQuestions(g.questions) }));
  const locked = !holds(features, FEATURE.CHANNELS);

  return (
    <div className="space-y-3">
      {savedLine}
      {!(later && !open) && lines.map((line, i) => <p key={i} className="rounded-card bg-muted px-3 py-2 text-body text-foreground">{line}</p>)}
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
