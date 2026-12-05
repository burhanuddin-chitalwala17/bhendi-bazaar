import Link from "next/link";

import { requireOrgMember } from "@/lib/org-auth";
import { ActionBar } from "@/components/shared/action-bar";
import { PageHeader } from "@/components/shared/page-shell";
import { PageTabs } from "@/components/shared/page-tabs";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { AUDIENCE_COPY } from "@/components/audience/audience-copy";
import { CustomersTabs } from "@/components/audience/customers-tabs";
import { CampaignsTable } from "@/components/campaigns/campaigns-table";
import { CAMPAIGNS_UI_COPY } from "@/components/campaigns/campaigns-copy";
import { campaignsDAL } from "@/data-access-layer/org/campaigns.dal";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { CAMPAIGN_CHIP, CHIP_STATES, isCampaignChip } from "@server/campaigns/campaign.types";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ROUTES } from "@server/shared/routes";

export const metadata = { title: ORG_PAGE_TITLES.customers, robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Customers → Campaigns (social-selling/whatsapp-campaigns R1, R7): Drafts · Scheduled · Sent. */
export default async function CampaignsPage({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: SearchParams }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  const raw = (await searchParams).chip;
  const rawChip = Array.isArray(raw) ? raw[0] : raw;
  const chip = isCampaignChip(rawChip) ? rawChip : CAMPAIGN_CHIP.DRAFTS;
  const header = (
    <>
      <PageHeader help="customers" title={AUDIENCE_COPY.title} />
      <CustomersTabs orgId={scope.orgId} current="campaigns" />
    </>
  );

  if (!scope.features.socialSelling) {
    return (
      <div className="space-y-4">
        <PlanBanner feature={FEATURE.SOCIAL_SELLING} />
        {header}
        <EmptyState title={CAMPAIGNS_UI_COPY.title} description={CAMPAIGNS_UI_COPY.emptyHint} />
      </div>
    );
  }

  const campaigns = await campaignsDAL.list(scope.orgId);
  if (!campaigns) {
    return (
      <div className="space-y-4">
        {header}
        <ErrorState description={CAMPAIGNS_UI_COPY.loadError} action={{ label: CAMPAIGNS_UI_COPY.tryAgain, href: ROUTES.org.customerCampaigns(scope.orgId, chip) }} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {header}
      <ActionBar>
        <Button asChild>
          <Link href={ROUTES.org.newCampaign(scope.orgId)}>
            <Icon name="add" />
            {CAMPAIGNS_UI_COPY.newCampaign}
          </Link>
        </Button>
      </ActionBar>
      <PageTabs
        label={CAMPAIGNS_UI_COPY.chipsLabel}
        current={chip}
        tabs={Object.values(CAMPAIGN_CHIP).map((key) => ({ key, label: CAMPAIGNS_UI_COPY.chips[key], href: ROUTES.org.customerCampaigns(scope.orgId, key === CAMPAIGN_CHIP.DRAFTS ? undefined : key) }))}
      />
      <CampaignsTable orgId={scope.orgId} campaigns={campaigns.filter((c) => CHIP_STATES[chip].includes(c.state))} />
    </div>
  );
}
