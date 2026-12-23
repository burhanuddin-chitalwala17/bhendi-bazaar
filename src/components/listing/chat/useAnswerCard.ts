"use client";

import { useCallback, useMemo, useState } from "react";
import type { ChatStore } from "@/lib/offline/draft-store";
import type { ChatReadingDTO } from "@server/listing/chat/chat.types";
import type { CardMatch } from "@/components/listing/QuestionCard";
import type { ChatQuestion, ListingQuestion } from "@server/listing/listing-questions.types";
import { CARD_COPY } from "./chat-copy";
import { CARD_PART, picksCount, picksOf, setOfPicks, type CardPart } from "./chat-walk";
import { SENT, type ChatSets, type SendOutcome } from "./useChatSets";
import { useCardPicks } from "./useCardPicks";
import { useQuestionWalk } from "./useQuestionWalk";
import { useCardRead } from "./useCardRead";

interface Args {
  store: ChatStore;
  productId: string | null;
  questions: readonly ChatQuestion[];
  sets: ChatSets;
  orgId: string;
  team: boolean;
  reading: ChatReadingDTO | null;
  /** Which questions this card walks and which picks it holds: the product's own, or the marketplaces' (C8). */
  part?: CardPart;
  /** The facts a save took (or queued), for the line a card says after it (C8). */
  onSaved?: (keys: string[], asked: readonly ListingQuestion[], outcome: Extract<SendOutcome, { kind: "saved" | "queued" }>) => void;
  /** The one marketplace this card's set is sent to once it saves (C8 on a product on sale, sale-preview D6); none for the plain card. */
  sendTo?: (walk: readonly ListingQuestion[]) => string | undefined;
}

/**
 * The question card as one thing (listing-chat C4): the picks held on the phone, the walk through the questions, and Save
 * answers, which hands one set to the line that sends them. The screen reads `saveNow` for Switch to form (Q14).
 */
export function useAnswerCard({ store, productId, questions, sets, orgId, team, reading, part = CARD_PART.ANSWERS, onSaved, sendTo }: Args) {
  const picks = useCardPicks(store, productId, part);
  // A fact a waiting set will save is not asked again while it waits.
  const open = useMemo(() => questions.filter((q) => !sets.pendingKeys.includes(q.key)), [questions, sets.pendingKeys]);
  const walk = useQuestionWalk(open, picks.work, picks.loaded, picks.seen, part);
  // Yes to a read answer picks it for the question it fits, which may be another than the one showing.
  const accept = useCallback(
    (match: CardMatch) => {
      const key = match.fact?.key ?? walk.current?.key ?? "";
      picks.pick(key, match.key, match.askId);
      if (key === walk.current?.key) walk.next();
    },
    [picks, walk],
  );
  const other = useCardRead({ orgId, productId, team, reading, factKey: walk.current?.key ?? null, accept });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = useCallback(async (): Promise<number> => {
    const count = picksCount(walk.walk, picks.work);
    const keys = Object.keys(picksOf(walk.walk, picks.work));
    if (count === 0 || saving) return 0;
    setSaving(true);
    setError(null);
    try {
      const set = setOfPicks(walk.walk, picks.work, picks.setId(() => crypto.randomUUID()));
      const to = sendTo?.(walk.walk);
      const outcome = await sets.send(to ? { ...set, sendTo: to } : set);
      if (outcome.kind === SENT.REFUSED) {
        setError(outcome.message || CARD_COPY.saveFailed);
        return 0;
      }
      if (outcome.kind === SENT.FAILED) {
        setError(CARD_COPY.saveFailed);
        return 0;
      }
      // Saved, or in the line to be sent: either way the picks are the set's now, and the card moves on.
      picks.saved();
      walk.reopen();
      onSaved?.(keys, walk.walk, outcome as Extract<SendOutcome, { kind: "saved" | "queued" }>);
      return outcome.kind === SENT.SAVED ? count : 0;
    } finally {
      setSaving(false);
    }
  }, [walk, picks, sets, saving, onSaved, sendTo]);

  return { picks, walk, other, accept, saving, error, save, count: picksCount(walk.walk, picks.work), saveNow: save, part };
}
export type AnswerCard = ReturnType<typeof useAnswerCard>;
