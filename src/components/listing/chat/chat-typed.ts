import { ApiError } from "@/lib/api-error";
import type { ChatLanguage, ChatReadResult, ChatReadingDTO } from "@server/listing/chat/chat.types";
import { chatApiClient } from "./chatApiClient";
import { READ_COPY, DEVICE_SENTENCE, sentenceFor } from "./chat-copy";
import { READ_GIVE_UP_MS, unreadableWords } from "./useCardRead";

/** The result of sending one typed message to be read: what came back, or the words for why nothing did (C1 Slow, C4 Refused). */
export const TYPED = { READ: "read", WORDS: "words" } as const;
export type TypedOutcome =
  | { kind: typeof TYPED.READ; result: ChatReadResult }
  | { kind: typeof TYPED.WORDS; words: string; /** The server recorded the message, so it will arrive with the next read of the chat. */ recorded: boolean };

interface Args {
  orgId: string;
  /** Makes the draft first when there is none (D4: a typed message is the first change), and gives its id. */
  ensure: () => Promise<string>;
  reading: ChatReadingDTO | null;
  factKey: string | null;
  language: ChatLanguage;
}

/**
 * One typed message, read once and never saved by this call (D4). A fresh `askId` every try, since a failed read is not replayed as
 * usable; the `messageKey` stays the same across tries, so the server records the shop's words once. A limit the server decided keeps its own words; paused or off, nothing is called and the card's words are returned.
 */
export async function readTyped(args: Args, text: string, messageKey?: string): Promise<TypedOutcome> {
  const unreadable = args.reading ? unreadableWords(args.reading) : null;
  if (unreadable) return { kind: TYPED.WORDS, words: unreadable, recorded: false };
  const gaveUp = sentenceFor(DEVICE_SENTENCE.GAVE_UP, args.language);
  let id: string;
  try {
    id = await args.ensure();
  } catch {
    return { kind: TYPED.WORDS, words: gaveUp, recorded: false };
  }
  try {
    return { kind: TYPED.READ, result: await chatApiClient.read(args.orgId, id, { askId: crypto.randomUUID(), text, factKey: args.factKey, ...(messageKey ? { messageKey } : {}) }, undefined, READ_GIVE_UP_MS) };
  } catch (error) {
    // The server writes the shop's words before it asks the model, so a limit or a failure there has kept them.
    if (error instanceof ApiError && error.status === 429) return { kind: TYPED.WORDS, words: error.message, recorded: true };
    return { kind: TYPED.WORDS, words: gaveUp, recorded: error instanceof ApiError && error.status >= 500 };
  }
}

export { READ_COPY };
