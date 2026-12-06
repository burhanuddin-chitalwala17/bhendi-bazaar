"use client";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import type { InboxPlatform } from "@server/inbox/inbox-view.types";
import { inboxApiClient } from "./inboxApiClient";

/** The list beside a thread (Q28): read once the pane is shown and its tab known, so a phone never asks for it. */
export function useListPane(orgId: string, platform: InboxPlatform | null, enabled: boolean) {
  return useAsyncData(() => inboxApiClient.list(orgId, { platform: platform! }), { enabled: enabled && platform !== null, refetchDependencies: [orgId, platform] });
}
