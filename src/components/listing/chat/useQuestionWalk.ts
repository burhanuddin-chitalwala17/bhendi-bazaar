"use client";

import { useEffect, useMemo, useState } from "react";
import type { ChatQuestion } from "@server/listing/listing-questions.types";
import type { CardWork } from "@/lib/offline/draft-store";
import { answeredInForm, CARD_PART, firstOpenIndex, formAnswerWords, walkQuestions, type CardPart } from "./chat-walk";

/**
 * Where the shop is in one card's questions (listing-chat C4): the dots, Back and Next, the review after the last, and what
 * the form answered meanwhile. The picks themselves are `useCardPicks`'s; this only decides which question is showing.
 */
export function useQuestionWalk(questions: readonly ChatQuestion[], work: CardWork, loaded: boolean, remember: (keys: string[]) => void, part: CardPart = CARD_PART.ANSWERS) {
  const walk = useMemo(() => walkQuestions(questions, work.muted, part), [questions, work.muted, part]);
  const [at, setAt] = useState<number | null>(null);
  const [inForm, setInForm] = useState<string | null>(null);
  const [first, setFirst] = useState(false);
  /** Change on the review list goes to that question and comes straight back to the list (C4 Success). */
  const [fromReview, setFromReview] = useState(false);
  const start = firstOpenIndex(walk, work);
  const index = Math.min(at ?? start, walk.length);
  const keys = walk.map((q) => q.key).join("|");

  // Back from the form: what it answered since the last look is said once, then this look is what is remembered (C10 Stale).
  useEffect(() => {
    if (!loaded) return;
    if (inForm === null && work.seen) {
      const gone = answeredInForm(work.seen, questions, work);
      setInForm(gone.length > 0 ? formAnswerWords(gone, questions) : "");
    } else if (inForm === null) setInForm("");
    remember(walk.map((q) => q.key));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the keys are what changes
  }, [loaded, keys]);

  const go = (to: number) => {
    setFirst(false);
    setAt(Math.max(0, Math.min(to, walk.length)));
  };
  const forward = () => (fromReview ? (setFromReview(false), go(walk.length)) : go(index + 1));
  return {
    walk,
    index,
    reviewing: walk.length > 0 && index >= walk.length,
    current: walk[index] ?? null,
    inForm: inForm || null,
    atFirstNote: first,
    next: forward,
    change: (to: number) => {
      setFromReview(true);
      go(to);
    },
    back: () => (index === 0 ? setFirst(true) : go(index - 1)),
    go,
    review: () => go(walk.length),
    reopen: () => {
      setFromReview(false);
      setAt(null);
    },
  };
}
