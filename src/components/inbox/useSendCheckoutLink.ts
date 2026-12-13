"use client";

import { useState } from "react";
import { useMutation } from "@/hooks/core/useMutation";
import { ApiError } from "@/lib/api-error";
import { orderCardApiClient } from "./replyApiClient";

/** Our own refusals (window ended, nothing in stock): the card changed, so Try again would never mend them. */
const REFUSED = new Set([409, 422]);

/** Send checkout link (inbox-whatsapp D4): one client id per send, so a double tap sends one message. */
export function useSendCheckoutLink(orgId: string, messageId: string, changed: () => void) {
  const [clientId, setClientId] = useState(() => crypto.randomUUID());
  const [refused, setRefused] = useState<string | null>(null);
  const send = useMutation(
    async () => {
      setRefused(null);
      try {
        const { message } = await orderCardApiClient.sendLink(orgId, messageId, { clientId });
        setClientId(crypto.randomUUID());
        changed();
        return message;
      } catch (error) {
        if (error instanceof ApiError && REFUSED.has(error.status)) {
          setRefused(error.message);
          changed();
          return null;
        }
        throw error;
      }
    },
    { showToast: false },
  );
  return { send, refused };
}
