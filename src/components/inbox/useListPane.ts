"use client";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import type { InboxPlatform } from "@server/inbox/inbox-view.types";
import { inboxApiClient } from "./inboxApiClient";

/** The list beside a thread (Q28): read only once the pane is shown, so a phone never asks for it. */
export function useListPane(orgId: string, platform: InboxPlatform, enabled: boolean) {
  return useAsyncData(() => inboxApiClient.list(orgId, { platform }), { enabled, refetchDependencies: [orgId, platform] });
}
