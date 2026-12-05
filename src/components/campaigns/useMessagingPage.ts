"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";

import type { MessagingPageDTO } from "@server/campaigns/campaigns.types";

/** The Messaging page as the last save left it; Load latest re-reads it from the server. */
export function useMessagingPage(initial: MessagingPageDTO) {
  const router = useRouter();
  const [page, setPage] = useState(initial);
  const reload = useCallback(() => router.refresh(), [router]);
  return { page, setPage, reload };
}
