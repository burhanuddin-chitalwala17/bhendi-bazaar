import Link from "next/link";
import { notFound } from "next/navigation";

import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { Button } from "@/components/ui/button";
import { ConsentBadges } from "@/components/audience/consent-badges";
import { ConsentMeaning } from "@/components/audience/consent-meaning";
import { ShowNumber } from "@/components/audience/show-number";
import { AUDIENCE_COPY, CONTACT_COPY, CONTACT_SOURCE_WORD, historyChange, historySource } from "@/components/audience/audience-copy";
import { audienceDAL } from "@/data-access-layer/org/audience.dal";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ROUTES } from "@server/shared/routes";
import { indiaMoment } from "@server/shared/india-time";

export const metadata = { title: ORG_PAGE_TITLES.contact, robots: { index: false, follow: false } };

/** A contact (audience ux.md journey 5; consent-core ux.md History): masked number, channels, history. */
export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; contactId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgId, contactId } = await params;
  const scope = await requireOrgMember(orgId);
  if (!scope.features.socialSelling) {
    return (
      <div className="space-y-4">
        <PlanBanner feature={FEATURE.SOCIAL_SELLING} />
        <PageHeader help="customers" title={ORG_PAGE_TITLES.contact} />
      </div>
    );
  }
  const allHistory = (await searchParams).history === "all";
  const contact = await audienceDAL.contact(scope.orgId, contactId, allHistory);
  if (!contact) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        help="customers"
        back={{ href: ROUTES.org.customers(scope.orgId), label: CONTACT_COPY.back }}
        title={contact.name ?? AUDIENCE_COPY.noName}
        description={contact.removedFromPhone ? AUDIENCE_COPY.removedFromPhone : CONTACT_SOURCE_WORD[contact.source]}
      />

      <section className="space-y-2">
        <SectionHeader title={CONTACT_COPY.phone} />
        {contact.phoneLast4 ? <ShowNumber orgId={scope.orgId} contactId={contact.id} last4={contact.phoneLast4} /> : <p className="text-small text-muted-foreground">{AUDIENCE_COPY.noPhone}</p>}
      </section>

      <section className="space-y-2">
        <SectionHeader title={CONTACT_COPY.channels} />
        <ConsentBadges whatsapp={contact.whatsapp} email={contact.email} />
        <ConsentMeaning whatsapp={contact.whatsapp} email={contact.email} history={contact.history} />
        <p className="text-small text-muted-foreground">{CONTACT_COPY.orderUpdates}</p>
      </section>

      <section className="space-y-2">
        <SectionHeader title={CONTACT_COPY.history} />
        {contact.history.length === 0 ? (
          <p className="text-small text-muted-foreground">{CONTACT_COPY.historyEmpty}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-card border border-border">
            {contact.history.map((entry, i) => (
              <li key={`${entry.at.toISOString()}-${i}`} className="px-4 py-3 text-small">
                {historyChange(entry.change)} · {historySource(entry.source, entry.change)} · {indiaMoment(entry.at)}
              </li>
            ))}
          </ul>
        )}
        {contact.moreHistory && (
          <Button asChild variant="outline" size="sm" className="min-h-10">
            <Link href={ROUTES.org.customerContact(scope.orgId, contact.id, true)}>{CONTACT_COPY.showAll}</Link>
          </Button>
        )}
      </section>
    </div>
  );
}
