"use client";

import { useCallback, useRef, useState } from "react";
import { useDelayedFlag } from "@/hooks/core/useDelayedFlag";
import { CHAT_AUTHOR, CHAT_MESSAGE_KIND, type ChatLanguage, type ChatMessageDTO, type ChatReadResult, type ChatReadingDTO, type ChatSetFields } from "@server/listing/chat/chat.types";
import type { ChatQuestion } from "@server/listing/listing-questions.types";
import type { CardMatch } from "@/components/listing/QuestionCard";
import { READ_SLOW_MS } from "@/components/listing/QuestionCard";
import { DEVICE_SENTENCE, MESSAGE_COPY, sentenceFor } from "./chat-copy";
import { readTyped, TYPED } from "./chat-typed";

/** What a read of a typed message asks the shop to confirm before anything is saved (D4): an answer, or a change to one field. */
export type Backed =
  | { kind: "answer"; match: CardMatch; words: string }
  | { kind: "field"; fields: ChatSetFields; words: string };

interface Args {
  orgId: string;
  team: boolean;
  /** Makes the draft when there is none, resolving to its id. */
  ensure: () => Promise<string>;
  reading: ChatReadingDTO | null;
  language: ChatLanguage;
  questions: readonly ChatQuestion[];
  /** The question the open card is on, which the read prefers (D4). */
  openKey: string | null;
  /** Yes to an answer: picks it on the card it belongs to. */
  accept: (match: CardMatch) => void;
  /** Yes to a field change: sent as a set; resolves to the reason it could not go. */
  sendFields: (fields: ChatSetFields) => Promise<string | null>;
  /** Numbers go to the numbers card, never straight in (programme Q18). */
  onNumbers: (result: ChatReadResult) => boolean;
  /** The product's state and messages read again: the language and the lines the server wrote arrive. */
  reread: () => Promise<unknown>;
  /** A line shown at once without a read (paused or off). */
  append: (message: ChatMessageDTO) => void;
}

const fieldWords = (field: string, language: ChatLanguage) =>
  sentenceFor(field === "name" ? DEVICE_SENTENCE.FIELD_NAME : field === "description" ? DEVICE_SENTENCE.FIELD_DESCRIPTION : DEVICE_SENTENCE.FIELD_KEY_FEATURES, language);

/**
 * The message box: anything the shop types is read once, shown back and taken only on Yes (listing-chat D4, "What a typed message
 * does"). One job: the read and what to say about it; the cards decide what Yes does. A fresh `askId` every try.
 */
export function useChatRead(args: Args) {
  const latest = useRef(args);
  latest.current = args;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [backed, setBacked] = useState<Backed | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [retry, setRetry] = useState<string | null>(null);
  const slow = useDelayedFlag(busy, READ_SLOW_MS);

  const run = useCallback(async (message: string) => {
    const o = latest.current;
    if (!message.trim()) return;
    setBacked(null);
    setLines([]);
    setRetry(null);
    setBusy(true);
    try {
      const outcome = await readTyped({ orgId: o.orgId, ensure: o.ensure, reading: o.reading, factKey: o.openKey, language: o.language }, message.trim());
      if (outcome.kind === TYPED.WORDS) {
        // Paused or off: nothing was called, so the words stay in the chat from here (Q11); a read that failed is retried by the shop.
        if (!outcome.recorded && o.reading && !o.reading.available) {
          o.append({
            id: `typed-${crypto.randomUUID()}`, createdAt: new Date().toISOString(),
            author: { kind: o.team ? CHAT_AUTHOR.TEAM : CHAT_AUTHOR.SHOP, name: null, mine: true },
            kind: CHAT_MESSAGE_KIND.SHOP_TEXT, text: message.trim(), sentence: null, facts: [], setKind: null,
          });
          setText("");
        } else setRetry(message.trim());
        setLines([outcome.words]);
        return;
      }
      const { result } = outcome;
      setText("");
      const language = result.language ?? o.language;
      const said: string[] = [];
      if (result.contactStripped) said.push(sentenceFor(DEVICE_SENTENCE.CONTACT_LEFT_OUT, language));
      if (result.intent === "ANSWER" && result.fact && result.answers?.[0]) {
        const answer = result.answers[0];
        const match: CardMatch = { key: answer.key, label: answer.label, fact: result.fact, askId: result.askId };
        setBacked({ kind: "answer", match, words: sentenceFor(DEVICE_SENTENCE.READ_BACK, language, { fact: result.fact.label, answer: answer.label }) });
      } else if (result.intent === "FIELD" && result.field && (result.text || result.features?.length)) {
        const fields: ChatSetFields = result.field === "keyFeatures" ? { keyFeatures: result.features ?? [] } : { [result.field]: result.text };
        const shown = result.field === "keyFeatures" ? (result.features ?? []).join(", ") : (result.text ?? "");
        setBacked({ kind: "field", fields, words: sentenceFor(DEVICE_SENTENCE.CHANGE_FIELD, language, { field: fieldWords(result.field, language), text: shown }) });
      } else if (result.intent === "NUMBERS") {
        if (!o.onNumbers(result)) said.push(sentenceFor(DEVICE_SENTENCE.NUMBERS_NONE, language));
      } else if (result.intent !== "OFF_TOPIC") {
        const open = o.openKey ? o.questions.find((q) => q.key === o.openKey) : undefined;
        said.push(sentenceFor(DEVICE_SENTENCE.NO_MATCH, language, { question: open && "label" in open ? open.label : MESSAGE_COPY.noQuestion }));
      }
      setLines(said);
    } finally {
      setBusy(false);
      // The shop's own words and anything the chat wrote arrive with the state; the language moves with it (Q15). The product
      // may have been made by this very message, so the newest reread is the one to call.
      await latest.current.reread();
    }
  }, []);

  const yes = useCallback(async () => {
    const held = backed;
    setBacked(null);
    if (!held) return;
    if (held.kind === "answer") return latest.current.accept(held.match);
    const problem = await latest.current.sendFields(held.fields);
    if (problem) setLines([problem]);
  }, [backed]);

  return {
    text, setText, busy, slow, backed, lines, canRetry: retry !== null,
    send: () => run(text),
    tryAgain: () => (retry ? run(retry) : undefined),
    yes,
    no: () => setBacked(null),
    dismiss: () => setLines([]),
  };
}
export type ChatRead = ReturnType<typeof useChatRead>;
