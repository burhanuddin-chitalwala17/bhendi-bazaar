"use client";

import { ResourceList, type ResourceColumn } from "@/components/shared/resource-list";
import { StatusBadge } from "@/components/shared/badges/StatusBadge";
import { formatDateTime } from "@/lib/format";
import { CAMPAIGN_STATE, type CampaignDTO } from "@server/campaigns/campaign.types";
import { ROUTES } from "@server/shared/routes";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";
import { stateTone } from "./campaign-view";

/** The shop's campaigns under one chip (R1, R7): every member sees every one. */
export function CampaignsTable({ orgId, campaigns }: { orgId: string; campaigns: CampaignDTO[] }) {
  const columns: ResourceColumn<CampaignDTO>[] = [
    { key: "name", label: CAMPAIGNS_UI_COPY.columns.name, phone: "title", cell: (c) => c.name },
    { key: "when", label: CAMPAIGNS_UI_COPY.columns.when, phone: "meta", cell: (c) => formatDateTime(c.scheduledAt ?? c.createdAt) },
    {
      key: "state",
      label: CAMPAIGNS_UI_COPY.columns.state,
      phone: "status",
      cell: (c) => <StatusBadge tone={stateTone(c.state)}>{CAMPAIGNS_UI_COPY.states[c.state]}</StatusBadge>,
    },
  ];
  return (
    <ResourceList
      rows={campaigns}
      rowKey={(c) => c.id}
      columns={columns}
      label={CAMPAIGNS_UI_COPY.listLabel}
      rowHref={(c) => (c.state === CAMPAIGN_STATE.DRAFT ? ROUTES.org.editCampaign(orgId, c.id) : ROUTES.org.campaign(orgId, c.id))}
      empty={{ title: CAMPAIGNS_UI_COPY.emptyChip, description: CAMPAIGNS_UI_COPY.emptyHint }}
    />
  );
}
