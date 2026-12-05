"use client";

import { useState } from "react";
import { useMutation } from "@/hooks/core/useMutation";
import { replyApiClient } from "./replyApiClient";

/** Hide or Unhide a comment on the platform (inbox-instagram D4): the thread changes only once the platform said done. */
export function useCommentHidden(orgId: string, conversationId: string, done: (messageId: string, hidden: boolean) => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const toggle = useMutation(async ({ messageId, hidden }: { messageId: string; hidden: boolean }) => {
    setBusy(messageId);
    try {
      const { comment } = await replyApiClient.setCommentHidden(orgId, conversationId, messageId, hidden);
      done(comment.id, comment.hidden);
      return comment;
    } finally {
      setBusy(null);
    }
  });
  return { busy, set: (messageId: string, hidden: boolean) => void toggle.mutate({ messageId, hidden }).catch(() => undefined) };
}
