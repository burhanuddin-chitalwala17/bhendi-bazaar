"use client";

import { useRouter } from "next/navigation";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import { useMutation } from "@/hooks/core/useMutation";
import type { CampaignDTO } from "@server/campaigns/campaign.types";
import { ROUTES } from "@server/shared/routes";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";
import { campaignsApiClient } from "./campaignsApiClient";

/** The review sheet's count (R2, D2): asked each time the sheet opens on a saved version; nothing is written. */
export function useCampaignReviewCount(orgId: string, campaign: CampaignDTO | null, open: boolean) {
  return useAsyncData(() => campaignsApiClient.review(orgId, campaign?.id ?? ""), {
    enabled: open && campaign !== null,
    refetchDependencies: [open, campaign?.id, campaign?.version],
  });
}

/** Send now or schedule what was reviewed, at the count on the button (Q3); the report page follows. */
export function useConfirmCampaign(orgId: string) {
  const router = useRouter();
  return useMutation(
    ({ campaign, count, scheduled }: { campaign: CampaignDTO; count: number; scheduled: boolean }) =>
      (scheduled ? campaignsApiClient.schedule : campaignsApiClient.send)(orgId, campaign.id, { version: campaign.version, count }),
    {
      errorMessage: CAMPAIGNS_UI_COPY.startFailed,
      onSuccess: ({ campaign }) => router.push(ROUTES.org.campaign(orgId, campaign.id)),
    },
  );
}
