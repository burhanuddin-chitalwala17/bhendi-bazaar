import { requireOrgMember } from "@/lib/org-auth";
import { ActionBar } from "@/components/shared/action-bar";
import { PageHeader } from "@/components/shared/page-shell";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { AUDIENCE_COPY, LISTS_COPY } from "@/components/audience/audience-copy";
import { CustomersTabs } from "@/components/audience/customers-tabs";
import { ListEditor } from "@/components/audience/list-editor";
import { ListsTable } from "@/components/audience/lists-table";
import { audienceDAL } from "@/data-access-layer/org/audience.dal";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ROUTES } from "@server/shared/routes";

export const metadata = { title: ORG_PAGE_TITLES.customers, robots: { index: false, follow: false } };

/** Customers → Lists (social-selling/audience ux.md journey 4, R5): by filter here, picked on Audience. */
export default async function CustomerListsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  const header = (
    <>
      <PageHeader help="customers" title={AUDIENCE_COPY.title} />
      <CustomersTabs orgId={scope.orgId} current="lists" />
    </>
  );

  if (!scope.features.socialSelling) {
    return (
      <div className="space-y-4">
        <PlanBanner feature={FEATURE.SOCIAL_SELLING} />
        {header}
        <EmptyState title={LISTS_COPY.empty} description={LISTS_COPY.emptyHint} />
      </div>
    );
  }

  const view = await audienceDAL.lists(scope.orgId);
  if (!view) {
    return (
      <div className="space-y-4">
        {header}
        <ErrorState description={LISTS_COPY.loadError} action={{ label: AUDIENCE_COPY.tryAgain, href: ROUTES.org.customerLists(scope.orgId) }} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {header}
      <ActionBar>
        <ListEditor orgId={scope.orgId} categories={view.categories} files={view.files} />
      </ActionBar>
      <ListsTable lists={view.lists} categories={view.categories} files={view.files} />
    </div>
  );
}
