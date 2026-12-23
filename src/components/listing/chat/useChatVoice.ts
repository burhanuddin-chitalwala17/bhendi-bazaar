"use client";

import type { Dispatch, SetStateAction } from "react";
import { VOICE_BOX } from "@server/content/voice/voice.constants";
import type { ChatReadingDTO } from "@server/listing/chat/chat.types";
import type { EnsuredProduct } from "@/components/listing/voice/useVoiceNotes";
import { useVoiceBox } from "@/components/listing/voice/useVoiceBox";
import { appendWords } from "@/components/listing/voice/voice-text";
import { unreadableWords } from "./useCardRead";

/** Makes the chat's product when there is none (a voice note is a first change, listing-drafts R1), and says what happened. */
export function ensuredOf(ensure: () => Promise<string>, online: boolean): () => Promise<EnsuredProduct> {
  return async () => {
    try {
      return { kind: "ready", id: await ensure() };
    } catch {
      return online ? { kind: "blocked" } : { kind: "offline" };
    }
  };
}

interface Args {
  orgId: string;
  team: boolean;
  online: boolean;
  productId: string | null;
  ensure: () => Promise<string>;
  reading: ChatReadingDTO | null;
  /** What is in the message box now, and where the spoken words go (after what is typed, Q7). */
  text: string;
  setText: Dispatch<SetStateAction<string>>;
}

/**
 * The microphone in the chat's message box (voice-input V1, R1). The words land in the box, are corrected there and are sent as
 * the shop's message, read by `CHAT_READ` as typed ones are, numbers included (D6): so the numbers heard are not used here.
 */
export function useChatVoice({ orgId, team, online, productId, ensure, reading, text, setText }: Args) {
  return useVoiceBox({
    orgId, team, online,
    // The team's chat has no message box to mount this in, so there is nothing to switch off here.
    enabled: true,
    box: VOICE_BOX.CHAT,
    productId,
    value: text,
    usage: null,
    // Where typed words cannot be read the microphone says so in the chat's own words, then that typing still works (Q8).
    refusal: reading ? unreadableWords(reading) : null,
    ensure: ensuredOf(ensure, online),
    onWords: (words) => setText((typed) => appendWords(typed, words)),
  });
}
