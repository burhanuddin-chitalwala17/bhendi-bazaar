"use client";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import { privacyApiClient } from "./privacyApiClient";

/** "Who has opened your chats" (R14, D9): read when the sheet or the settings tab shows it. */
export function usePrivacyLog(orgId: string, enabled = true) {
  return useAsyncData(async () => (await privacyApiClient.log(orgId)).privacy, { enabled, refetchDependencies: [orgId, enabled] });
}
