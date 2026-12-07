"use client";

import { useMutation } from "@/hooks/core/useMutation";
import { audienceApiClient } from "./audienceApiClient";
import { CONTACT_COPY } from "./audience-copy";

/** Show's one call; the number lives only in this hook's state, never in the page (Q19). */
export function useShowNumber(orgId: string, contactId: string) {
  const { mutate, isLoading, data } = useMutation(() => audienceApiClient.showNumber(orgId, contactId), { errorMessage: CONTACT_COPY.showFailed });
  return { show: () => mutate().catch(() => undefined), showing: isLoading, phone: data?.phone ?? null };
}
