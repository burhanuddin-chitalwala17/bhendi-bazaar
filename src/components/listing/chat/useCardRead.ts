"use client";

import { useCallback, useMemo } from "react";
import { ApiError } from "@/lib/api-error";
import { ASSIST_REFUSAL } from "@server/listing/assist.types";
import type { ChatReadingDTO } from "@server/listing/chat/chat.types";
import type { CardMatch, CardOther } from "@/components/listing/QuestionCard";
import { FEATURE } from "@/components/subscriptions/features";
import { QUESTION_COPY } from "@/components/listing/question-copy";
import { chatApiClient } from "./chatApiClient";
import { READ_COPY } from "./chat-copy";

/** The device gives a read up here, though the server's own call stops sooner (C1 Slow). */
export const READ_GIVE_UP_MS = 15_000;
const OFF = new Set<string>([ASSIST_REFUSAL.PLATFORM_OFF, ASSIST_REFUSAL.FEATURE_OFF]);

/** The words for a card's "Other" when typed answers cannot be read: paused for a limit, off for a switch (C4 Refused, Q11). */
export const unreadableWords = (reading: ChatReadingDTO): string | null => (reading.available ? null : reading.refusal && OFF.has(reading.refusal) ? READ_COPY.off : READ_COPY.paused);

/**
 * "Other" on a question card (listing-chat C4): the typed answer is read by `CHAT_READ`, shown back and taken only on Yes. A
 * fresh `askId` for every try, since a failed read is not replayed as usable (U3). The shop's message box, which reads whatever
 * is typed anywhere, is unit 6's (`useChatRead`); this is only the card's own box. The team taps answers: it has no read (R14).
 */
export function useCardRead(args: { orgId: string; productId: string | null; team: boolean; reading: ChatReadingDTO | null; factKey: string | null; accept: (match: CardMatch) => void }): CardOther | undefined {
  const { orgId, productId, team, reading, factKey, accept } = args;
  const read = useCallback(
    async (text: string): Promise<CardMatch | null> => {
      const refusal = reading ? unreadableWords(reading) : null;
      if (refusal) throw new Error(refusal);
      if (!productId) throw new Error(READ_COPY.gaveUp);
      try {
        const result = await chatApiClient.read(orgId, productId, { askId: crypto.randomUUID(), text, factKey }, undefined, READ_GIVE_UP_MS);
        const answer = result.intent === "ANSWER" ? result.answers?.[0] : undefined;
        if (!answer) return null;
        return { key: answer.key, label: answer.label, ...(result.fact ? { fact: result.fact } : {}), askId: result.askId };
      } catch (error) {
        // A limit or a switch the server decided keeps its own words; anything else is the give-up line.
        throw new Error(error instanceof ApiError && error.status === 429 ? error.message : READ_COPY.gaveUp);
      }
    },
    [orgId, productId, reading, factKey],
  );
  return useMemo(
    () =>
      team
        ? undefined
        : {
            read,
            feature: FEATURE.AI_LISTING,
            accept,
            confirm: {
              words: (match: CardMatch, question: string) => READ_COPY.readBack(match.fact?.label ?? question, match.label),
              yes: QUESTION_COPY.yes,
              no: READ_COPY.askAgain,
              reading: READ_COPY.slow,
              miss: READ_COPY.noMatch,
            },
          },
    [team, read, accept],
  );
}
