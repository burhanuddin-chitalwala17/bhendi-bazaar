import { notFound, redirect } from "next/navigation";

import { requireOrgMember } from "@/lib/org-auth";
import { ActionBar } from "@/components/shared/action-bar";
import { StatusBadge } from "@/components/shared/badges/StatusBadge";
import { PageHeader } from "@/components/shared/page-shell";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { CampaignActions } from "@/components/campaigns/campaign-actions";
import { CampaignReport } from "@/components/campaigns/campaign-report";
import { stateTone } from "@/components/campaigns/campaign-view";
import { CAMPAIGNS_UI_COPY } from "@/components/campaigns/campaigns-copy";
import { campaignsDAL, type CampaignReportData } from "@/data-access-layer/org/campaigns.dal";
import { formatDate } from "@/lib/format";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { CAMPAIGN_STATE } from "@server/campaigns/campaign.types";
import { ROUTES } from "@server/shared/routes";

export const metadata = { title: ORG_PAGE_TITLES.customers, robots: { index: false, follow: false } };

const when = (iso: string | null) => (iso ? formatDate(iso, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

/** The one line that says where the campaign stands (ux.md "Report" state matrix, R5). */
function standing({ campaign, report, names }: CampaignReportData): string | null {
  const who = (id: string | null) => (id && names[id]) || CAMPAIGNS_UI_COPY.someone;
  switch (campaign.state) {
    case CAMPAIGN_STATE.SCHEDULED:
      return CAMPAIGNS_UI_COPY.goesAt(when(campaign.scheduledAt), report.confirmed);
    case CAMPAIGN_STATE.SENDING:
      return CAMPAIGNS_UI_COPY.sending(report.sent, report.confirmed);
    case CAMPAIGN_STATE.STOPPED:
      return CAMPAIGNS_UI_COPY.stoppedBy(who(campaign.stoppedById), report.sent, report.notSent.total);
    case CAMPAIGN_STATE.LATE:
      return CAMPAIGNS_UI_COPY.late(when(campaign.scheduledAt));
    case CAMPAIGN_STATE.CANCELLED:
      return CAMPAIGNS_UI_COPY.cancelled;
    case CAMPAIGN_STATE.DONE:
      return report.sent < report.confirmed ? CAMPAIGNS_UI_COPY.fewer(report.sent, report.confirmed - report.sent) : null;
    default:
      return null;
  }
}

/** A campaign's report (whatsapp-campaigns R5–R7, A3, A4). */
export default async function CampaignReportPage({ params }: { params: Promise<{ orgId: string; campaignId: string }> }) {
  const { orgId: rawOrgId, campaignId } = await params;
  const scope = await requireOrgMember(rawOrgId);
  const orgId = scope.orgId;
  const data = await campaignsDAL.report(orgId, campaignId);
  if (data === undefined) notFound();
  if (!data) {
    return (
      <div className="space-y-4">
        <PageHeader help="customers" title={CAMPAIGNS_UI_COPY.title} />
        <ErrorState description={CAMPAIGNS_UI_COPY.loadError} action={{ label: CAMPAIGNS_UI_COPY.tryAgain, href: ROUTES.org.campaign(orgId, campaignId) }} />
      </div>
    );
  }
  const { campaign, report, names } = data;
  if (campaign.state === CAMPAIGN_STATE.DRAFT) redirect(ROUTES.org.editCampaign(orgId, campaign.id));
  // No plan gate here: a shop whose plan lapsed mid-send can still stop it and read what went (Q22h).
  const name = (id: string | null) => (id && names[id]) || CAMPAIGNS_UI_COPY.someone;
  const line = standing(data);
  const started = campaign.state !== CAMPAIGN_STATE.SCHEDULED && campaign.state !== CAMPAIGN_STATE.LATE && campaign.state !== CAMPAIGN_STATE.CANCELLED;

  return (
    <div className="space-y-4">
      <PageHeader help="customers" title={campaign.name} />
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={stateTone(campaign.state)}>{CAMPAIGNS_UI_COPY.states[campaign.state]}</StatusBadge>
        {line && <p className="text-body font-semibold tabular-nums">{line}</p>}
      </div>
      <p className="text-small text-muted-foreground">
        {[
          CAMPAIGNS_UI_COPY.createdBy(name(campaign.createdById)),
          campaign.scheduledById && CAMPAIGNS_UI_COPY.scheduledBy(name(campaign.scheduledById)),
          campaign.startedById && CAMPAIGNS_UI_COPY.startedBy(name(campaign.startedById)),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <ActionBar>
        <CampaignActions orgId={orgId} campaign={campaign} pending={report.pending} />
      </ActionBar>
      {started && <CampaignReport report={report} />}
    </div>
  );
}
