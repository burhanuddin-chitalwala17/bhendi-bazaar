"use client";

import { useState } from "react";
import { useMutation } from "@/hooks/core/useMutation";
import type { ChatTemplateDTO } from "@server/campaigns/campaigns.types";
import type { TemplateReplyDTO } from "@server/inbox/inbox-send.types";
import { replyApiClient } from "./replyApiClient";

/**
 * The template picker (inbox-whatsapp D3, ux journey 3): the list is read when it opens; Send goes
 * through campaigns' door. One client id per pick, so a double tap sends once.
 */
export function useTemplatePicker(orgId: string, conversationId: string, sent: (template: ChatTemplateDTO, answer: TemplateReplyDTO) => void) {
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState<ChatTemplateDTO[] | null>(null);
  const [clientId, setClientId] = useState(() => crypto.randomUUID());

  const load = useMutation(
    async () => {
      const { templates: list } = await replyApiClient.templates(orgId, conversationId);
      setTemplates(list);
      return list;
    },
    { showToast: false },
  );

  const send = useMutation(async (template: ChatTemplateDTO) => {
    const { template: answer } = await replyApiClient.sendTemplate(orgId, conversationId, { clientId, templateId: template.id });
    sent(template, answer);
    setClientId(crypto.randomUUID());
    setOpen(false);
    return answer;
  });

  const toggle = (next: boolean) => {
    setOpen(next);
    if (next) void load.mutate().catch(() => undefined);
  };

  return { open, toggle, templates, loading: load.isLoading, error: load.error, send };
}
