import { notFound } from "next/navigation";

import { requireOrgMember } from "@/lib/org-auth";
import { bulkPublishDAL } from "@/data-access-layer/bulk-publish.dal";
import { PageShell, PageHeader } from "@/components/shared/page-shell";
import { BulkPublish } from "@/components/channel/bulk-publish";
import { BULK, SOURCE_LABEL } from "@/components/channel/bulk-publish-copy";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { FEATURE } from "@/components/subscriptions/features";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";

export const metadata = {
  title: ORG_PAGE_TITLES.bulk,
  robots: { index: false, follow: false },
};

/** The bulk page (bulk-publish ux.md): a shop's whole range onto one channel, in three decisions. */
export default async function BulkPublishPage({ params }: { params: Promise<{ orgId: string; channel: string }> }) {
  const { orgId, channel } = await params;
  const scope = await requireOrgMember(orgId);
  const page = await bulkPublishDAL.page(scope.orgId, channel);
  if (!page) notFound();
  const { overview, run } = page;
  const title = overview.source === SOCIAL_PLATFORM.WHATSAPP ? BULK.whatsappTitle : BULK.title(SOURCE_LABEL[overview.source]);
  return (
    <PageShell width="narrow">
      <PageHeader help="channels" title={title} />
      {overview.source !== SOCIAL_PLATFORM.WHATSAPP && !scope.features.channels && <PlanBanner feature={FEATURE.CHANNELS} />}
      <BulkPublish orgId={scope.orgId} overview={overview} initialRun={run} />
    </PageShell>
  );
}
