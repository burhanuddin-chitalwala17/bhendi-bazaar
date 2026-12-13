"use client";

import { useState } from "react";
import { useServerForm } from "@/hooks/core/useServerForm";
import { privateReplySchema, type PrivateReplyInput } from "@/lib/validation/schemas/inbox-reply.schema";
import { replyApiClient } from "./replyApiClient";

const fresh = (): PrivateReplyInput => ({ clientId: crypto.randomUUID(), text: "" });

/** A comment's one private reply (inbox-instagram D3): sent at once, no hold; answers the DM it went into. */
export function usePrivateReply(orgId: string, conversationId: string) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useServerForm<PrivateReplyInput>({
    schema: privateReplySchema,
    defaultValues: fresh(),
    toastErrors: false,
    submit: async (body) => {
      const { reply } = await replyApiClient.privateReply(orgId, conversationId, body);
      setSentTo(reply.conversationId);
      return reply;
    },
    onSuccess: () => form.reset(fresh()),
  });
  return { form, sentTo };
}
