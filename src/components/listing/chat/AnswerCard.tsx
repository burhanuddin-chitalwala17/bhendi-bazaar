"use client";

import { Button } from "@/components/ui/button";
import { useState, type ReactNode } from "react";
import { QuestionCard, type CardAnswer } from "@/components/listing/QuestionCard";
import { CARD_COPY } from "./chat-copy";
import { CardVoiceBox, type CardVoiceArgs } from "./CardVoiceBox";
import type { ListingQuestion } from "@server/listing/listing-questions.types";
import { answerWords, asCardQuestion } from "./chat-walk";
import type { AnswerCard as AnswerCardState } from "./useAnswerCard";

/** Picking a chip or a yes and no answers the question and moves on; a typed box waits for Next (C4 First use). */
const MOVES_ON = new Set(["choice", "boolean"]);

/**
 * One question at a time with dots, then the list of every answer and Save answers (listing-chat C4, journey 1). The card is
 * bulk-photo-drop's, in its one-product mode; this owns only what the chat adds round it.
 */
export function AnswerCard({ card, onSale, lead = CARD_COPY.lead, titleOf, under, voice, saveLabel = CARD_COPY.save }: {
  card: AnswerCardState;
  /** Gives the card's "Other" box its microphone (voice-input V1); absent for the team, who tap answers. */
  voice?: Omit<CardVoiceArgs, "factKey">;
  onSale: boolean;
  /** The line above the dots: "Buyers will want to know", or "For the marketplaces" (C8). */
  lead?: string;
  /** The heading of one question, when it says more than its label ("asked by Amazon"). */
  titleOf?: (question: ListingQuestion) => ReactNode;
  /** What sits under the open question: "Same as…" under the type's questions (C6). */
  under?: (question: ListingQuestion) => ReactNode;
  /** The Save button's words: "Save and send to Amazon" on a marketplace's card (C8). */
  saveLabel?: string;
}) {
  const { walk, picks } = card;
  const [reopened, setReopened] = useState(false);
  if (walk.walk.length === 0) return null;
  const note = walk.inForm;

  // Nothing picked and nothing left to ask: the list is folded to one line the shop can open, so it never sits in the chat.
  if (walk.reviewing && card.count === 0 && !reopened) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-card border border-border bg-card px-4 py-2">
        <p className="text-small text-muted-foreground">{CARD_COPY.detailsFolded(walk.walk.length)}</p>
        <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={() => setReopened(true)}>{CARD_COPY.reopen}</Button>
      </div>
    );
  }

  if (walk.reviewing) {
    return (
      <section aria-label={CARD_COPY.reviewAria} className="space-y-3 rounded-card border border-border bg-card p-4">
        {note && <p role="status" className="text-small text-muted-foreground">{CARD_COPY.savedInForm(note)}</p>}
        <h3 className="text-label font-semibold text-foreground">{CARD_COPY.review}</h3>
        <ul className="space-y-2">
          {walk.walk.map((question, i) => {
            const value = picks.work.answers[question.key];
            const words = value !== undefined ? answerWords(question, value) : picks.work.notSure.includes(question.key) ? CARD_COPY.notSure : CARD_COPY.skipped;
            return (
              <li key={question.key} className="flex items-center justify-between gap-3">
                <span className="min-w-0 break-words text-body">
                  {question.label}: <span className={value === undefined ? "text-muted-foreground" : "font-medium"}>{words}</span>
                </span>
                <Button type="button" variant="ghost" size="sm" className="min-h-10 shrink-0" onClick={() => walk.change(i)}>{CARD_COPY.change}</Button>
              </li>
            );
          })}
        </ul>
        {onSale && card.count > 0 && <p className="text-small text-muted-foreground">{CARD_COPY.onSaleSave}</p>}
        {card.error && <p role="alert" className="text-small text-destructive">{card.error}</p>}
        {card.count > 0 && (
          <Button type="button" className="min-h-11" pending={card.saving} onClick={() => void card.save()}>
            {card.error ? CARD_COPY.tryAgain : saveLabel}
          </Button>
        )}
      </section>
    );
  }

  const question = walk.current;
  if (!question) return null;
  const value = picks.work.answers[question.key] ?? null;
  const move = (next: CardAnswer | null) => {
    if (next === null) return picks.unpick(question.key);
    picks.pick(question.key, next);
    if (MOVES_ON.has(question.answer)) walk.next();
  };
  return (
    <div className="space-y-2">
      {note && <p role="status" className="text-small text-muted-foreground">{CARD_COPY.savedInForm(note)}</p>}
      {walk.atFirstNote && <p role="status" className="text-small text-muted-foreground">{CARD_COPY.firstQuestion}</p>}
      <QuestionCard
        key={question.key}
        question={asCardQuestion(question)}
        lead={lead}
        title={titleOf ? titleOf(question) : question.label}
        value={value}
        onValue={move}
        dots={{ index: walk.index, total: walk.walk.length }}
        other={card.other && voice ? { ...card.other, renderBox: (box) => <CardVoiceBox args={{ ...voice, factKey: question.key }} {...box} /> } : card.other}
        nav={{
          onBack: walk.back,
          onForward: () => {
            if (value === null) picks.skip(question.key);
            walk.next();
          },
        }}
        onNotSure={() => {
          picks.notSure(question.key);
          walk.next();
        }}
        applyLabel={CARD_COPY.next}
        busy={false}
        onApply={walk.next}
      />
      {under?.(question)}
    </div>
  );
}
