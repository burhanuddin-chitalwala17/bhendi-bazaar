"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useMutation } from "@/hooks/core/useMutation";
import type { CampaignDTO } from "@server/campaigns/campaign.types";
import { ROUTES } from "@server/shared/routes";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";
import { campaignsApiClient } from "./campaignsApiClient";

/** How often a sending report reads itself again; a hidden tab does not ask. */
export const REPORT_REFRESH_MS = 5_000;

/** Stop sending, Cancel campaign, Send now (R5, Q13, ux.md journeys 3 and 6): each answers the campaign, then the page reads itself again. */
export function useCampaignCommands(orgId: string, id: string) {
  const router = useRouter();
  const options = { errorMessage: CAMPAIGNS_UI_COPY.actionFailed, onSuccess: () => router.refresh() };
  return {
    stop: useMutation(() => campaignsApiClient.stop(orgId, id), options),
    cancel: useMutation(() => campaignsApiClient.cancel(orgId, id), options),
    sendNow: useMutation(() => campaignsApiClient.resume(orgId, id), options),
  };
}

/** Duplicate a stopped one into a new draft with the same message and list, opened in the editor. */
export function useDuplicateCampaign(orgId: string) {
  const router = useRouter();
  return useMutation(
    (c: CampaignDTO) =>
      campaignsApiClient.create(orgId, { name: CAMPAIGNS_UI_COPY.copyOf(c.name).slice(0, 80), templateId: c.templateId, values: c.values, productIds: c.productIds, listId: c.listId, scheduledAt: null }),
    { errorMessage: CAMPAIGNS_UI_COPY.actionFailed, onSuccess: ({ campaign }) => router.push(ROUTES.org.editCampaign(orgId, campaign.id)) },
  );
}

/** "Sending · 64 of 104" moves while the shop watches; leave and come back reads it afresh anyway. */
export function useRefreshWhile(active: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REPORT_REFRESH_MS);
    return () => clearInterval(timer);
  }, [active, router]);
}
