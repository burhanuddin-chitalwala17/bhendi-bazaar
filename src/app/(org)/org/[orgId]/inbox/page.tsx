import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { PrivacyLine } from "@/components/inbox/privacy-line";
import { InboxTabs } from "@/components/inbox/inbox-tabs";
import { INBOX_COPY, PRIVACY_COPY } from "@/components/inbox/inbox-copy";
import { ALL_FILTER, pickFilter, pickTab } from "@/components/inbox/inbox-view";
import { ProductQuestionsStrip } from "@/components/inbox/product-questions-strip";
import { autoRepliesDAL } from "@/data-access-layer/org/auto-replies.dal";
import { inboxDAL } from "@/data-access-layer/org/inbox.dal";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ROUTES } from "@server/shared/routes";
import Link from "next/link";
import { redirect } from "next/navigation";

export const metadata = { title: ORG_PAGE_TITLES.inbox, robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The Inbox (social-selling inbox-core ux.md "Inbox list"): a tab per platform, its filters, its rows. */
export default async function InboxPage({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: SearchParams }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  const raw = await searchParams;

  const header = (
    <div className="flex flex-col gap-1">
      <PageHeader
        help="inbox"
        title={INBOX_COPY.title}
        actions={
          <Button asChild variant="ghost" shape="icon" size="lg">
            <Link href={ROUTES.org.inboxSettings(scope.orgId)} prefetch={false} aria-label={INBOX_COPY.settings}>
              <Icon name="settings" size="md" />
            </Link>
          </Button>
        }
      />
      <PrivacyLine orgId={scope.orgId} />
    </div>
  );
  const nothingConnected = (
    <EmptyState
      title={INBOX_COPY.emptyNothingTitle}
      description={`${INBOX_COPY.emptyNothingBody} ${PRIVACY_COPY.firstUse}`}
      action={{ label: INBOX_COPY.connect, href: ROUTES.org.channels(scope.orgId) }}
    />
  );

  // Without Social selling the screen stays, under its lock (ux-patterns §8).
  if (!scope.features.socialSelling) {
    return (
      <div className="space-y-4">
        <PlanBanner feature={FEATURE.SOCIAL_SELLING} />
        {header}
        {nothingConnected}
      </div>
    );
  }

  const { tabs, counts, readAt } = await inboxDAL.overview(scope.orgId);
  const tab = pickTab(tabs, counts, one(raw.tab));
  if (!tab) {
    return (
      <div className="space-y-4">
        {header}
        {nothingConnected}
      </div>
    );
  }

  const tabCounts = counts.platforms.find((c) => c.platform === tab) ?? { needsYou: 0, unread: 0 };
  const filter = pickFilter(one(raw.filter), tabCounts.needsYou);
  const filterKey = filter ?? ALL_FILTER;
  // Defaults become the address, so a switch in place and Back both start from a full one.
  if (one(raw.tab) !== tab || one(raw.filter) !== filterKey) redirect(ROUTES.org.inbox(scope.orgId, tab, filterKey));
  const [page, strip] = await Promise.all([inboxDAL.firstPage(scope.orgId, tab, filter), autoRepliesDAL.productStrip(scope.orgId)]);

  return (
    <div className="space-y-4">
      {header}
      <InboxTabs
        orgId={scope.orgId}
        tabs={tabs}
        counts={counts}
        countsReadAt={readAt}
        initial={{ platform: tab, filterKey, page }}
        between={<ProductQuestionsStrip orgId={scope.orgId} strip={strip} />}
      />
    </div>
  );
}
