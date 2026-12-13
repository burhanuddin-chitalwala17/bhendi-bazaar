"use client";

import { useServerForm } from "@/hooks/core/useServerForm";
import { useMutation } from "@/hooks/core/useMutation";
import { replySchema, type ReplyInput } from "@/lib/validation/schemas/inbox-reply.schema";
import type { SentReplyDTO } from "@server/inbox/inbox-send.types";
import { replyApiClient } from "./replyApiClient";
import { MESSAGE_STATE } from "@server/inbox/inbox.types";

const fresh = (text = ""): ReplyInput => ({ clientId: crypto.randomUUID(), text });

/**
 * The reply box (R5, R9, Q16): Send holds the reply 7 s on the server and empties the box; Undo
 * puts the text back; Try again re-queues a reply that was not sent. A double tap is one reply: the
 * box's client id stays until the server has answered.
 */
export function useReplyBox(
  orgId: string,
  conversationId: string,
  on: {
    sent: (message: SentReplyDTO, text: string, mediaId: string | null) => void;
    moved: (messageId: string, state: SentReplyDTO["state"]) => void;
  },
) {
  const form = useServerForm<ReplyInput>({
    schema: replySchema,
    defaultValues: fresh(),
    toastErrors: false,
    submit: async (reply) => {
      const { message } = await replyApiClient.send(orgId, conversationId, reply);
      on.sent(message, reply.text, reply.mediaId ?? null);
      return message;
    },
    onSuccess: () => form.reset(fresh()),
  });

  const undo = useMutation(
    async (messageId: string) => {
      const { reply } = await replyApiClient.undo(orgId, messageId);
      on.moved(messageId, MESSAGE_STATE.CANCELLED);
      // A draft typed during the hold stays (ux "Stale"); the undone text goes before it.
      const draft = form.getValues("text").trim();
      form.reset({ ...fresh(draft ? `${reply.text}\n${draft}` : reply.text), ...(reply.mediaId ? { mediaId: reply.mediaId } : {}) });
      return reply;
    },
  );

  const retry = useMutation(async (messageId: string) => {
    const { message } = await replyApiClient.retry(orgId, messageId);
    on.moved(messageId, message.state);
    return message;
  });

  return { form, undo, retry };
}
