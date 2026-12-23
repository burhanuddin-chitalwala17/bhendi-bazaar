"use client";

import { useRef } from "react";
import { VOICE_BOX } from "@server/content/voice/voice.constants";
import type { ChatReadingDTO } from "@server/listing/chat/chat.types";
import { VoiceBox } from "@/components/listing/voice/VoiceBox";
import { useVoiceBox } from "@/components/listing/voice/useVoiceBox";
import { appendWords } from "@/components/listing/voice/voice-text";
import { QUESTION_COPY } from "@/components/listing/question-copy";
import { ensuredOf } from "./useChatVoice";
import { unreadableWords } from "./useCardRead";

export interface CardVoiceArgs {
  orgId: string;
  productId: string | null;
  online: boolean;
  /** The question the card is on: the note belongs to it (box ANSWER, voice-input D2). */
  factKey: string | null;
  reading: ChatReadingDTO | null;
  ensure: () => Promise<string>;
}

/**
 * A question card's "Other" box with its microphone (voice-input V1, journey 3): the words land in the box to correct, and the
 * card's own "Use this answer" reads them as the answer, shown back to confirm. Numbers heard are not used here (D6).
 */
export function CardVoiceBox({ args, value, onChange }: { args: CardVoiceArgs; value: string; onChange: (value: string) => void }) {
  // The words are placed after whatever is in the box when they land, which may be later than this render.
  const latest = useRef(value);
  latest.current = value;
  const voice = useVoiceBox({
    orgId: args.orgId, team: false, online: args.online, enabled: true,
    box: VOICE_BOX.ANSWER, factKey: args.factKey, productId: args.productId, value, usage: null,
    refusal: args.reading ? unreadableWords(args.reading) : null,
    ensure: ensuredOf(args.ensure, args.online),
    onWords: (words) => onChange(appendWords(latest.current, words)),
  });
  return <VoiceBox voice={voice} value={value} onChange={onChange} label={QUESTION_COPY.otherLabel} rows={1} />;
}
