"use client";

import { useCallback, useState } from "react";
import { useSuggest, PREPARED, type Prepared } from "@/components/shared/forms/product/useSuggest";
import { useAssistUsage } from "@/components/shared/forms/product/useAssistUsage";
import { PANEL, type PanelKind } from "@/components/shared/forms/product/assist-panel";
import type { SuggestionResultDTO } from "@server/listing/assist.types";
import type { ChatDraft } from "./useChatDraft";
import type { ChatPhotos } from "./useChatPhotos";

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

  const prepare = useCallback(async (): Promise<Prepared> => {
    await photos.settled();
    const id = draft.idNow();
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
    },
    refreshUsage: usage.refresh,
  });
  /** The read's own suggestion, applied by the server with no call (video-input D6): shown as a reply is, and the chat read again. */
  const adopt = useCallback(
    (reply: SuggestionResultDTO) => {
      setResult(reply);
      setAsked(true);
      afterAsk();
    },
    [afterAsk],
  );
  return { ...suggest, result, asked, usage: usage.usage, dismissResult: () => setResult(null), adopt };
}
export type ChatSuggest = ReturnType<typeof useChatSuggest>;
