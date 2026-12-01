import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { PageTabs } from "@/components/shared/page-tabs";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { PrivacyLog } from "@/components/inbox/privacy-log";
import { INBOX_COPY, PRIVACY_COPY } from "@/components/inbox/inbox-copy";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { ROUTES } from "@server/shared/routes";

export const metadata = { title: ORG_PAGE_TITLES.inboxSettings, robots: { index: false, follow: false } };

/**
 * The Inbox's settings (ux "Inbox settings"): Privacy, free whatever the plan (R14). Auto-replies
 * joins as a tab when enquiry-autoreplies builds it (its unit 3).
 */
export default async function InboxSettingsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  const here = ROUTES.org.inboxSettings(scope.orgId);
  return (
    <div className="space-y-6">
      <PageHeader help="inbox" back={{ href: ROUTES.org.inbox(scope.orgId), label: INBOX_COPY.title }} title={INBOX_COPY.settings} />
      <PageTabs label={INBOX_COPY.settings} current="privacy" tabs={[{ key: "privacy", label: PRIVACY_COPY.settingsTab, href: here }]} />
      <section className="space-y-3">
        <SectionHeader title={PRIVACY_COPY.whoOpened} />
        <ul className="flex list-disc flex-col gap-2 pl-5 text-small text-muted-foreground">
          {PRIVACY_COPY.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <PrivacyLog orgId={scope.orgId} />
      </section>
    </div>
  );
}
