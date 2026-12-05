"use client";

import { useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { CAMPAIGN_STATE, type CampaignDTO } from "@server/campaigns/campaign.types";
import { ROUTES } from "@server/shared/routes";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";
import { useCampaignCommands, useDuplicateCampaign, useRefreshWhile } from "./useCampaignActions";

const quiet = (p: Promise<unknown>) => void p.catch(() => undefined);

/** The report's actions by state (ux.md "Report" state matrix). `pending` is how many a stop would leave unsent. */
export function CampaignActions({ orgId, campaign, pending }: { orgId: string; campaign: CampaignDTO; pending: number }) {
  const [stopping, setStopping] = useState(false);
  const { stop, cancel, sendNow } = useCampaignCommands(orgId, campaign.id);
  const duplicate = useDuplicateCampaign(orgId);
  useRefreshWhile(campaign.state === CAMPAIGN_STATE.SENDING);

  const cancelButton = (
    <Button variant="outline" pending={cancel.isLoading} onClick={() => quiet(cancel.mutate())}>
      {CAMPAIGNS_UI_COPY.cancelCampaign}
    </Button>
  );

  switch (campaign.state) {
    case CAMPAIGN_STATE.SCHEDULED:
      return (
        <div className="flex flex-wrap gap-2">
          {cancelButton}
          <Button asChild>
            <Link href={ROUTES.org.editCampaign(orgId, campaign.id)}>{CAMPAIGNS_UI_COPY.edit}</Link>
          </Button>
        </div>
      );
    case CAMPAIGN_STATE.LATE:
      return (
        <div className="flex flex-wrap gap-2">
          {cancelButton}
          <Button pending={sendNow.isLoading} onClick={() => quiet(sendNow.mutate())}>
            {CAMPAIGNS_UI_COPY.sendNow}
          </Button>
        </div>
      );
    case CAMPAIGN_STATE.SENDING:
      return (
        <HandoffSheet
          open={stopping}
          onOpenChange={setStopping}
          wide={HANDOFF_WIDE.POPOVER}
          title={CAMPAIGNS_UI_COPY.stopTitle}
          description={CAMPAIGNS_UI_COPY.stopBody(pending)}
          closeLabel={CAMPAIGNS_UI_COPY.keepSending}
          trigger={<Button variant="outline">{CAMPAIGNS_UI_COPY.stopSending}</Button>}
        >
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStopping(false)}>
              {CAMPAIGNS_UI_COPY.keepSending}
            </Button>
            <Button variant="destructive" pending={stop.isLoading} onClick={() => quiet(stop.mutate().then(() => setStopping(false)))}>
              {CAMPAIGNS_UI_COPY.stop}
            </Button>
          </div>
        </HandoffSheet>
      );
    case CAMPAIGN_STATE.STOPPED:
      return (
        <Button variant="outline" pending={duplicate.isLoading} onClick={() => quiet(duplicate.mutate(campaign))}>
          {CAMPAIGNS_UI_COPY.duplicate}
        </Button>
      );
    default:
      return null;
  }
}
