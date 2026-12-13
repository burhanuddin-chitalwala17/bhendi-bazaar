"use client";

import { useRouter } from "next/navigation";

import { useMutation } from "@/hooks/core/useMutation";
import { messagingApiClient } from "./messagingApiClient";
import { MESSAGING_COPY } from "./messaging-copy";

/** Archive (Q7): gone from the list here and deleted at WhatsApp; the list re-reads. */
export function useArchiveTemplate(orgId: string) {
  const router = useRouter();
  return useMutation((id: string) => messagingApiClient.archiveTemplate(orgId, id), {
    successMessage: MESSAGING_COPY.templates.archivedToast,
    errorMessage: MESSAGING_COPY.saveFailed,
    onSuccess: () => router.refresh(),
  });
}
