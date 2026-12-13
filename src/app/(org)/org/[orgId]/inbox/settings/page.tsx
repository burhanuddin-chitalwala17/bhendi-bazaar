import { Suspense } from "react";
import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { PageTabs } from "@/components/shared/page-tabs";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { PrivacyLog } from "@/components/inbox/privacy-log";
import { AutoRepliesTab } from "@/components/inbox/auto-replies-tab";
import { AutoRepliesSkeleton } from "@/components/inbox/auto-replies-skeleton";
import { AUTO_REPLIES_COPY } from "@/components/inbox/auto-replies-copy";
import { INBOX_COPY, PRIVACY_COPY } from "@/components/inbox/inbox-copy";
import { autoRepliesDAL } from "@/data-access-layer/org/auto-replies.dal";
import { commentRulesDAL } from "@/data-access-layer/org/comment-rules.dal";
import { postsDAL } from "@/data-access-layer/org/posts.dal";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { ROUTES } from "@server/shared/routes";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const metadata = { title: ORG_PAGE_TITLES.inboxSettings, robots: { index: false, follow: false } };

const AUTO_REPLIES = "auto-replies";

async function AutoReplies({ orgId }: { orgId: string }) {
  const [tab, shopWide, products] = await Promise.all([autoRepliesDAL.tab(orgId), commentRulesDAL.shopWide(orgId), postsDAL.products(orgId)]);
  if (!tab) return <ErrorState description={AUTO_REPLIES_COPY.unavailable} action={{ label: AUTO_REPLIES_COPY.tryAgain, href: ROUTES.org.inboxSettings(orgId, AUTO_REPLIES) }} />;
  // The shop-wide rule's picker searches the shop's own products, as the composer's does (comment-automations Q24).
  const picker = { searchPath: `/api/org/${orgId}/promotions/products`, initial: products.products };
  return <AutoRepliesTab orgId={orgId} initial={tab} shopWide={shopWide} shopWidePicker={picker} />;
}

/**
 * The Inbox's settings (ux "Inbox settings"): Privacy, free whatever the plan (R14), and Auto-replies
 * (enquiry-autoreplies ux), under the Social selling lock.
 */
export default async function InboxSettingsPage({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  const [{ orgId }, query] = await Promise.all([params, searchParams]);
  const scope = await requireOrgMember(orgId);
  const current = query.tab === AUTO_REPLIES ? AUTO_REPLIES : "privacy";
  return (
    <div className="space-y-6">
      <PageHeader help="inbox" back={{ href: ROUTES.org.inbox(scope.orgId), label: INBOX_COPY.title }} title={INBOX_COPY.settings} />
      <PageTabs
        label={INBOX_COPY.settings}
        current={current}
        tabs={[
          { key: "privacy", label: PRIVACY_COPY.settingsTab, href: ROUTES.org.inboxSettings(scope.orgId) },
          { key: AUTO_REPLIES, label: AUTO_REPLIES_COPY.tab, href: ROUTES.org.inboxSettings(scope.orgId, AUTO_REPLIES) },
        ]}
      />
      {current === AUTO_REPLIES ? (
        scope.features.socialSelling ? (
          <Suspense fallback={<AutoRepliesSkeleton />}>
            <AutoReplies orgId={scope.orgId} />
          </Suspense>
        ) : (
          <PlanBanner feature={FEATURE.SOCIAL_SELLING} />
        )
      ) : (
        <section className="space-y-3">
          <SectionHeader title={PRIVACY_COPY.whoOpened} />
          <ul className="flex list-disc flex-col gap-2 pl-5 text-small text-muted-foreground">
            {PRIVACY_COPY.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <PrivacyLog orgId={scope.orgId} />
        </section>
      )}
    </div>
  );
}
