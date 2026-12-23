"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { assistRefusalMessage } from "@server/listing/assist-counts";
import type { AssistUsageDTO } from "@server/listing/assist.types";
import type { HeardNumber } from "@server/content/voice/voice.types";
import { VOICE_BOX, type VoiceBox } from "@server/content/voice/voice.constants";
import { useRecordingLeaveGuard } from "./useRecordingLeaveGuard";
import { useSignedInUserId } from "./useSignedInUser";
import type { VoiceStore } from "@/lib/offline/draft-store";
import { useVoiceNotes, VOICE_STATUS, type EnsuredProduct } from "./useVoiceNotes";
import { RECORDER, useVoiceRecorder } from "./useVoiceRecorder";
import { MIC_PROBLEM, STOPPED_BY, WARN_AT_MS } from "./voice-recorder";
import { VOICE_COPY } from "./voice-copy";
import { clock, markHolds } from "./voice-text";

export interface VoiceBoxArgs {
  orgId: string;
  team: boolean;
  online: boolean;
  /** False for a read-only view: no microphone. */
  enabled: boolean;
  box: VoiceBox;
  factKey?: string | null;
  productId: string | null;
  /** What is in the box now, for the voice mark and the limit. */
  value: string;
  /** Makes the product exist (the form's autosave) and says whether it does. */
  ensure: () => Promise<EnsuredProduct>;
  /** The spoken words, to be placed in the box (after what is typed, Q7), and the numbers heard in them (only the form uses those, Q9). */
  onWords: (text: string, numbers: HeardNumber[]) => void;
  /** The assistant's standing: when the box's words cannot be read, the mic says why (Q8). */
  usage: AssistUsageDTO | null;
  /** The chat's and a card's own refusal words, where they are not the assistant's: they say why typed words cannot be read (Q8). */
  refusal?: string | null;
  /** For a test: the phone's store. */
  store?: VoiceStore;
}

/**
 * One notes-style box's voice: the recorder, the note's trip, the words' mark and the things that refuse a tap (voice-input
 * V1-V4). It holds state; `VoiceBox` renders it.
 */
export function useVoiceBox(args: VoiceBoxArgs) {
  const userId = useSignedInUserId();
  const [from, setFrom] = useState<{ text: string; partial: boolean } | null>(null);
  const [sentByLimit, setSentByLimit] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [tapNotice, setTapNotice] = useState<string | null>(null);
  /** The person has been through V5 once and tried again: a second block says "Still blocked". */
  const [triedAgain, setTriedAgain] = useState(false);

  const notes = useVoiceNotes({
    orgId: args.orgId,
    team: args.team,
    userId,
    online: args.online,
    box: args.box,
    factKey: args.factKey,
    productId: args.productId,
    ensure: args.ensure,
    store: args.store,
    onWords: (words) => {
      setFrom({ text: words.text, partial: words.partial });
      setSentByLimit(false);
      args.onWords(words.text, words.numbers);
      setAnnounce(VOICE_COPY.writtenOut);
    },
  });

  const recorder = useVoiceRecorder({
    onRecorded: (recording, by) => {
      setSentByLimit(by === STOPPED_BY.LIMIT);
      void notes.submit(recording);
    },
  });

  const recording = recorder.phase !== RECORDER.IDLE;
  const asking = useRecordingLeaveGuard(recording, recorder.discard);
  const leaveAsking = useRef(false);
  useEffect(() => {
    leaveAsking.current = asking.asking;
  }, [asking.asking]);

  const standing = args.usage?.standing ?? null;
  const own = args.refusal ?? (standing ? assistRefusalMessage(standing.reason, { dailyProducts: args.usage?.dailyLimit ?? 0, until: standing.until ? new Date(standing.until) : null }) : null);
  const refusal = own ? `${own} ${VOICE_COPY.stillTyping}` : null;

  /** The microphone, tapped: the box's own refusal first, then a note still on its way, then the recorder. */
  const tap = useCallback(() => {
    if (notes.holding) return setTapNotice(VOICE_COPY.stillWriting);
    if (refusal) return setTapNotice(refusal);
    setTapNotice(null);
    setTriedAgain(false);
    notes.close();
    setSentByLimit(false);
    void recorder.start();
  }, [notes, refusal, recorder]);

  /** Another action (Write it for me, Add photos) while a recording is live: say so and do nothing (Q19). */
  const guardOthers = useCallback(() => {
    if (!recording) return false;
    setTapNotice(VOICE_COPY.sendOrBin);
    return true;
  }, [recording]);

  const send = recorder.send;
  const bin = recorder.discard;
  useEffect(() => {
    if (recorder.phase !== RECORDER.RECORDING && recorder.phase !== RECORDER.KEPT) return;
    const onKey = (event: KeyboardEvent) => {
      // Large screens only (ux.md V2), and never from another control, the leave dialog or another field.
      if (!window.matchMedia?.("(min-width: 1024px)").matches || leaveAsking.current) return;
      const target = event.target as HTMLElement | null;
      if (target && target !== document.body && !target.closest("[data-testid=voice-recorder]")) return;
      if (target?.closest("button")) return;
      if (event.key === "Enter") {
        event.preventDefault();
        send();
      } else if (event.key === "Escape") bin();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recorder.phase, send, bin]);

  const elapsed = clock(recorder.elapsedMs);
  const thirty = Math.floor(recorder.elapsedMs / 30_000) * 30_000;
  const live = recorder.elapsedMs >= WARN_AT_MS ? VOICE_COPY.secondsLeft : thirty > 0 ? VOICE_COPY.announceTime(clock(thirty)) : "";

  return {
    available: !!userId && args.enabled,
    recorder,
    notes,
    recording,
    elapsed,
    warn: recorder.phase === RECORDER.RECORDING && recorder.elapsedMs >= WARN_AT_MS,
    live,
    announce,
    sentByLimit,
    tapNotice,
    clearNotice: () => setTapNotice(null),
    /** A line the box's owner wants said under it (the 2,000-character rule at Write it for me). */
    say: setTapNotice,
    tap,
    guardOthers,
    mark: from && markHolds(args.value, from.text) ? from : null,
    leave: asking,
    typeInstead: () => {
      notes.close();
      recorder.clearProblem();
      setTapNotice(null);
      setTriedAgain(false);
    },
    /** V5's sheet stays up while the retry starts, so it does not flash shut and open again. */
    allowOpen: recorder.problem === MIC_PROBLEM.BLOCKED || (triedAgain && recorder.phase === RECORDER.STARTING),
    stillBlocked: triedAgain && recorder.problem === MIC_PROBLEM.BLOCKED,
    tryAllowAgain: () => {
      setTriedAgain(true);
      void recorder.start();
    },
    blockedNote: notes.view.status === VOICE_STATUS.REFUSED ? `${notes.view.message ?? ""} ${VOICE_COPY.stillTyping}`.trim() : null,
  };
}
export type VoiceBoxView = ReturnType<typeof useVoiceBox>;
export { VOICE_BOX };
