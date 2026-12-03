"use client";

import { toast } from "sonner";

import { useMutation } from "@/hooks/core/useMutation";
import { formatCount } from "@/lib/format";
import type { MessagingPageDTO } from "@server/campaigns/campaigns.types";
import { messagingApiClient } from "./messagingApiClient";
import { MESSAGING_COPY } from "./messaging-copy";

/** Send held (ux.md journey 3): releases what the limit held, through every check again (D4). */
export function useSendHeld(orgId: string, onDone: (page: MessagingPageDTO) => void) {
  return useMutation(() => messagingApiClient.sendHeld(orgId), {
    errorMessage: MESSAGING_COPY.saveFailed,
    onSuccess: ({ result, page }) => {
      toast.success(MESSAGING_COPY.limit.sent(formatCount(result.queued)));
      onDone(page);
    },
  });
}
