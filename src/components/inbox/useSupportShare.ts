"use client";

import { useState } from "react";
import { useMutation } from "@/hooks/core/useMutation";
import type { SupportShareDTO } from "@server/inbox/inbox-privacy.types";
import { SHARE_COPY } from "./inbox-copy";
import { privacyApiClient } from "./privacyApiClient";

/** One chat's share with support (R14, Q21): Share for a request, 48 hours; Stop sharing ends it. */
export function useSupportShare(orgId: string, conversationId: string, initial: SupportShareDTO | null) {
  const [share, setShare] = useState(initial);
  const start = useMutation(
    async (requestId: string) => (await privacyApiClient.share(orgId, conversationId, { requestId })).share,
    { onSuccess: (made) => setShare(made), successMessage: SHARE_COPY.shared },
  );
  const stop = useMutation(async () => privacyApiClient.stopSharing(orgId, conversationId), {
    onSuccess: () => setShare(null),
    successMessage: SHARE_COPY.stopped,
  });
  return { share, start, stop };
}
