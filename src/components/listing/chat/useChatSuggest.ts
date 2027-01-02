"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSuggest, PREPARED, type Prepared } from "@/components/shared/forms/product/useSuggest";
import { useAssistUsage } from "@/components/shared/forms/product/useAssistUsage";
import { PANEL, type PanelKind } from "@/components/shared/forms/product/assist-panel";
import type { SuggestionResultDTO } from "@server/listing/assist.types";
import type { ChatDraft } from "./useChatDraft";
import type { ChatPhotos } from "./useChatPhotos";

/** A reading that failed is asked again on its own until this many have failed in a row; then Try again is the shop's. */
export const AUTO_TRIES = 3;
const RETRY_AFTER_MS = [2_000, 4_000];

interface Args {
  orgId: string;
  team: boolean;
  online: boolean;
  draft: ChatDraft;
  photos: ChatPhotos;
  /** The count line and the standing refusal are read when the sheet opens, not on every chat. */
  usageOn: boolean;
  /** The suggestion was written or tried: the chat's questions are read again, since what was filled moves them. */
  afterAsk: () => void;
}

/**
 * "Write it for me" from the photo sheet (listing-chat C2, C3): ai-listing-assist's own ask, its fifteen seconds, its
 * `askId` kept while no answer came back, its words for every refusal. The chat adds only what comes after: the result.
 */
export function useChatSuggest({ orgId, team, online, draft, photos, usageOn, afterAsk }: Args) {
  const [result, setResult] = useState<SuggestionResultDTO | null>(null);
  const [asked, setAsked] = useState(false);
  const usage = useAssistUsage(orgId, team, usageOn);
  const failures = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The try about to be made on its own after a failure (2 or 3), or null when none is waiting. */
  const [retrying, setRetrying] = useState<number | null>(null);
  const askRef = useRef<() => Promise<void>>(async () => undefined);

  const prepare = useCallback(async (): Promise<Prepared> => {
    await photos.settled();
    // The draft is made here, by the shop's tap, never by a photo landing (auto-listing: no draft before Write it for me).
    const id = draft.idNow() ?? (await photos.commit().catch(() => null));
    return id ? { kind: PREPARED.READY, id } : { kind: PREPARED.BLOCKED };
  }, [draft, photos]);

  const suggest = useSuggest({
    orgId, team, online,
    photos: () => ({ landed: photos.landedNow(), uploading: photos.uploading, failed: photos.failed }),
    uploading: photos.uploading,
    prepare,
    onBegin: () => setAsked(true),
    onEnd: () => undefined,
    onResult: (reply) => {
      setResult(reply);
      usage.adopt(reply.usage);
    },
    // The server may still have filled the draft before the device gave up: read it again (D8).
    onTimeout: afterAsk,
    onFinished: (kind: PanelKind) => {
      usage.refresh();
      if (kind !== PANEL.OFFLINE) afterAsk();
      // Only "the service didn't answer" is tried again: a refusal, a limit or an unusable answer would fail the same way and cost again.
      if (kind !== PANEL.FAILED) {
        failures.current = 0;
        return;
      }
      failures.current += 1;
      if (failures.current >= AUTO_TRIES) return;
      setRetrying(failures.current + 1);
      timer.current = setTimeout(() => {
        timer.current = null;
        setRetrying(null);
        void askRef.current();
      }, RETRY_AFTER_MS[failures.current - 1] ?? RETRY_AFTER_MS[RETRY_AFTER_MS.length - 1]);
    },
    refreshUsage: usage.refresh,
  });
  useEffect(() => {
    askRef.current = suggest.ask;
  }, [suggest.ask]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  /** The shop's own Try again: a fresh round of automatic tries. */
  const retry = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setRetrying(null);
    failures.current = 0;
    return suggest.ask();
  }, [suggest]);
  /** The read's own suggestion, applied by the server with no call (video-input D6): shown as a reply is, and the chat read again. */
  const adopt = useCallback(
    (reply: SuggestionResultDTO) => {
      setResult(reply);
      setAsked(true);
      afterAsk();
    },
    [afterAsk],
  );
  // A try waiting to be made counts as running, so the cards that wait for the reading don't flash in between tries.
  return { ...suggest, running: suggest.running || retrying !== null, retrying, retry, result, asked, usage: usage.usage, dismissResult: () => setResult(null), adopt };
}
export type ChatSuggest = ReturnType<typeof useChatSuggest>;
