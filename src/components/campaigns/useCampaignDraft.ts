"use client";

import { useRef, useState } from "react";
import type { ZodType } from "zod";

import { useServerForm } from "@/hooks/core/useServerForm";
import { campaignDraftSchema, type CampaignDraftBody } from "@/lib/validation/schemas/campaign.schema";
import type { CampaignDTO } from "@server/campaigns/campaign.types";
import { ROUTES } from "@server/shared/routes";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";
import { campaignsApiClient } from "./campaignsApiClient";

export type DraftIntent = "save" | "review";

/**
 * The one-page editor's form (R1, ux.md "Partial"): every save is the draft, at the version last saved. Review saves
 * first, so the sheet always counts what is on screen.
 */
export function useCampaignDraft(orgId: string, initial: CampaignDTO | null, onReview: (campaign: CampaignDTO) => void) {
  const [saved, setSaved] = useState<CampaignDTO | null>(initial);
  const intent = useRef<DraftIntent>("save");
  const form = useServerForm<CampaignDraftBody>({
    schema: campaignDraftSchema as unknown as ZodType<CampaignDraftBody>,
    defaultValues: {
      name: initial?.name ?? "",
      templateId: initial?.templateId ?? null,
      values: initial?.values ?? {},
      productIds: initial?.productIds ?? [],
      listId: initial?.listId ?? null,
      scheduledAt: initial?.scheduledAt ? new Date(initial.scheduledAt) : null,
    },
    fallbackMessage: CAMPAIGNS_UI_COPY.saveFailed,
    submit: async (body) => {
      const { campaign } = saved ? await campaignsApiClient.edit(orgId, saved.id, { ...body, version: saved.version }) : await campaignsApiClient.create(orgId, body);
      return campaign;
    },
    onSuccess: (result) => {
      const campaign = result as CampaignDTO;
      if (!saved) window.history.replaceState(null, "", ROUTES.org.editCampaign(orgId, campaign.id));
      setSaved(campaign);
      if (intent.current === "review") onReview(campaign);
    },
    successMessage: CAMPAIGNS_UI_COPY.saved,
  });
  const submitAs = (next: DraftIntent) => () => {
    intent.current = next;
  };
  return { form, saved, submitAs };
}
