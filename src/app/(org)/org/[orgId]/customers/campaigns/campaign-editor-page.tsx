import { notFound, redirect } from "next/navigation";

import { requireOrgMember } from "@/lib/org-auth";
import type { PortalNavKey } from "@/components/layout/portal-nav";
import { PageHeader } from "@/components/shared/page-shell";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { CampaignEditor } from "@/components/campaigns/campaign-editor";
import { CAMPAIGNS_UI_COPY } from "@/components/campaigns/campaigns-copy";
import { campaignsDAL } from "@/data-access-layer/org/campaigns.dal";
import { CAMPAIGN_STATE } from "@server/campaigns/campaign.types";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ROUTES } from "@server/shared/routes";

/** The editor, new or a draft (whatsapp-campaigns R1, R3, ux.md "Editor and review"); a started one opens its report. */
export async function CampaignEditorPage({ orgId: rawOrgId, campaignId, help }: { orgId: string; campaignId?: string; help: PortalNavKey }) {
  const scope = await requireOrgMember(rawOrgId);
  const orgId = scope.orgId;
  const title = <PageHeader help={help} title={CAMPAIGNS_UI_COPY.newCampaign} />;
  if (!scope.features.socialSelling) {
    return (
      <div className="space-y-4">
        <PlanBanner feature={FEATURE.SOCIAL_SELLING} />
        {title}
        <EmptyState title={CAMPAIGNS_UI_COPY.title} description={CAMPAIGNS_UI_COPY.emptyHint} />
      </div>
    );
  }

  const data = await campaignsDAL.editor(orgId, campaignId);
  if (data === undefined) notFound();
  if (!data) {
    return (
      <div className="space-y-4">
        {title}
        <ErrorState description={CAMPAIGNS_UI_COPY.loadError} action={{ label: CAMPAIGNS_UI_COPY.tryAgain, href: campaignId ? ROUTES.org.editCampaign(orgId, campaignId) : ROUTES.org.newCampaign(orgId) }} />
      </div>
    );
  }
  // An edit returns a scheduled one to a draft (Q13); anything that started is only read.
  if (data.campaign && data.campaign.state !== CAMPAIGN_STATE.DRAFT && data.campaign.state !== CAMPAIGN_STATE.SCHEDULED) redirect(ROUTES.org.campaign(orgId, data.campaign.id));

  const header = <PageHeader help={help} title={data.campaign?.name ?? CAMPAIGNS_UI_COPY.newCampaign} />;
  if (data.templates.length === 0) {
    return (
      <div className="space-y-4">
        {header}
        <EmptyState title={CAMPAIGNS_UI_COPY.title} description={CAMPAIGNS_UI_COPY.noTemplates} action={{ label: CAMPAIGNS_UI_COPY.seeTemplates, href: ROUTES.org.channels(orgId) }} />
      </div>
    );
  }
  if (data.lists.every((l) => l.optedIn === 0)) {
    return (
      <div className="space-y-4">
        {header}
        <EmptyState title={CAMPAIGNS_UI_COPY.title} description={CAMPAIGNS_UI_COPY.noList} action={{ label: CAMPAIGNS_UI_COPY.goToAudience, href: ROUTES.org.customers(orgId) }} />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {header}
      <CampaignEditor orgId={orgId} campaign={data.campaign} templates={data.templates} lists={data.lists} products={data.products} />
    </div>
  );
}
