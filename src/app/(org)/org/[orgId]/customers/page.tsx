import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { PageTabs } from "@/components/shared/page-tabs";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { Input } from "@/components/ui/input";
import { ContactList } from "@/components/audience/contact-list";
import { ContactImportSheet } from "@/components/audience/contact-import-sheet";
import { CustomersTabs } from "@/components/audience/customers-tabs";
import { GrowCard } from "@/components/audience/grow-card";
import { AUDIENCE_COPY } from "@/components/audience/audience-copy";
import { audienceDAL } from "@/data-access-layer/org/audience.dal";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { AUDIENCE_CHIP, AUDIENCE_PAGE_SIZE, isAudienceChip, type AudienceChip } from "@server/audience/audience-view.types";
import { PAGE_SIZE_OPTIONS } from "@server/shared/pagination";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ROUTES } from "@server/shared/routes";

export const metadata = { title: ORG_PAGE_TITLES.customers, robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const positive = (raw: string | undefined) => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

/** Customers → Audience (social-selling/audience ux.md journeys 1, 2, 7; R1, R6, R7, R8). Lists has its own route; Campaigns comes later. */
export default async function CustomersPage({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: SearchParams }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  const raw = await searchParams;
  const rawChip = one(raw.chip);
  const chip: AudienceChip = isAudienceChip(rawChip) ? rawChip : AUDIENCE_CHIP.ALL;
  const q = one(raw.q)?.trim().slice(0, 80) || undefined;
  const size = positive(one(raw.size));
  const pageSize = size && (PAGE_SIZE_OPTIONS as readonly number[]).includes(size) ? size : AUDIENCE_PAGE_SIZE;

  const header = (
    <>
      <PageHeader help="customers" title={AUDIENCE_COPY.title} />
      <CustomersTabs orgId={scope.orgId} current="audience" />
    </>
  );

  // Without Social selling the screen stays, under its lock (ux-patterns §8).
  if (!scope.features.socialSelling) {
    return (
      <div className="space-y-4">
        <PlanBanner feature={FEATURE.SOCIAL_SELLING} />
        {header}
        <EmptyState title={AUDIENCE_COPY.firstUse} description={AUDIENCE_COPY.emptyOptedIn} />
      </div>
    );
  }

  const view = await audienceDAL.overview(scope.orgId, { chip, q, page: positive(one(raw.page)), pageSize });
  if (!view) {
    return (
      <div className="space-y-4">
        {header}
        <ErrorState description={AUDIENCE_COPY.loadError} action={{ label: AUDIENCE_COPY.tryAgain, href: ROUTES.org.customers(scope.orgId, { chip, q }) }} />
      </div>
    );
  }

  const { figures, phoneContacts, page, pickedLists, firstOffer } = view;
  const empty = q
    ? { title: AUDIENCE_COPY.chips[chip], description: AUDIENCE_COPY.emptySearch }
    : { title: AUDIENCE_COPY.chips[chip], description: chip === AUDIENCE_CHIP.OPTED_IN ? AUDIENCE_COPY.emptyOptedIn : AUDIENCE_COPY.emptyChip };

  return (
    <div className="space-y-4">
      {header}
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-title font-semibold">{AUDIENCE_COPY.figures(figures.whatsapp, figures.email)}</p>
          {phoneContacts && <p className="text-small text-muted-foreground">{AUDIENCE_COPY.phoneContacts(phoneContacts)}</p>}
        </div>
        <ContactImportSheet orgId={scope.orgId} />
      </div>
      <GrowCard orgId={scope.orgId} offer={firstOffer} />
      {figures.contacts === 0 ? (
        <EmptyState title={AUDIENCE_COPY.firstUse} description={AUDIENCE_COPY.emptyOptedIn} />
      ) : (
        <>
          <form action={ROUTES.org.customers(scope.orgId)} method="get" className="flex gap-2">
            {chip !== AUDIENCE_CHIP.ALL && <input type="hidden" name="chip" value={chip} />}
            {pageSize !== AUDIENCE_PAGE_SIZE && <input type="hidden" name="size" value={pageSize} />}
            <Input name="q" type="search" defaultValue={q ?? ""} placeholder={AUDIENCE_COPY.search} aria-label={AUDIENCE_COPY.search} />
          </form>
          <PageTabs
            label={AUDIENCE_COPY.chipsLabel}
            current={chip}
            tabs={Object.values(AUDIENCE_CHIP).map((key) => ({ key, label: AUDIENCE_COPY.chips[key], href: ROUTES.org.customers(scope.orgId, { chip: key === AUDIENCE_CHIP.ALL ? undefined : key, q }) }))}
          />
          <ContactList key={`${chip}:${q ?? ""}`} orgId={scope.orgId} chip={chip} q={q} page={page} empty={empty} pickedLists={pickedLists} />
        </>
      )}
    </div>
  );
}
