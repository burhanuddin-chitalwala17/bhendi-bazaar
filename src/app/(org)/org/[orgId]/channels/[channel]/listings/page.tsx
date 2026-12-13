import Link from "next/link";
import { notFound } from "next/navigation";

import { requireOrgMember } from "@/lib/org-auth";
import { channelListingsDAL, type ListingsTab } from "@/data-access-layer/channel-listings.dal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ListingList } from "@/components/channel/listing-list";
import { StockSyncSection } from "@/components/channel/stock-sync-section";
import { channelStockDAL } from "@/data-access-layer/channel-stock.dal";
import { platformListingDAL } from "@/data-access-layer/platform-listing.dal";
import { LISTING, PROBLEMS, PUBLISH } from "@/components/channel/platform-listing-copy";
import { SameItemCard } from "@/components/channel/same-item-card";
import { GroupPicker } from "@/components/channel/group-picker";
import { GROUP } from "@/components/channel/family-copy";
import { orgsDAL } from "@/data-access-layer/admin/orgs.dal";
import { ListingDetailsPanel } from "@/components/channel/listing-details-panel";
import { ReadAgainButton } from "@/components/channel/read-again-button";
import { WhatsAppDone } from "@/components/channel/whatsapp-done";
import { ReadProgressRefresher } from "@/components/channel/read-progress-refresher";
import { LISTINGS } from "@/components/channel/listing-copy";
import { LISTINGS_SETTLE, WHATSAPP_SETTLE } from "@/components/channel/settle-copy";
import { READ_ERROR, READ_STATE, SETTLE_STATE, isMarketplaceChannel } from "@server/channels/channel-connection.types";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";
import { CHANNEL } from "@server/shared/channels";
import { PageHeader } from "@/components/shared/page-shell";
import { ROUTES } from "@server/shared/routes";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { LockedAction } from "@/components/subscriptions/locked-action";
import { FEATURE } from "@/components/subscriptions/features";

export const metadata = {
  title: ORG_PAGE_TITLES.listings,
  robots: { index: false, follow: false },
};

type Search = { tab?: string; q?: string; more?: string; listing?: string; left?: string; pick?: string; fix?: string };

/** One marketplace's listings and their links (channel-import spec R1–R7, R10, ux.md "Listings page"). */
export default async function ChannelListingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; channel: string }>;
  searchParams: Promise<Search>;
}) {
  const { orgId, channel } = await params;
  const search = await searchParams;
  const scope = await requireOrgMember(orgId);
  const tab: ListingsTab = search.tab === "notLinked" ? "notLinked" : "linked";
  const q = search.q?.trim() || null;
  const pages = Math.max(1, Number.parseInt(search.more ?? "1", 10) || 1);

  const showLeftOff = tab === "notLinked" && search.left === "1";
  const picking = tab === "notLinked" && search.pick === "1";
  // Linked listings the marketplace complains of (marketplace-publish Q23).
  const showProblems = tab === "linked" && search.fix === "1";
  // A WhatsApp catalogue has no stock sync or publish of its own (whatsapp-catalogue-import Q5).
  const marketplace = isMarketplaceChannel(channel);
  const [data, org, stock, waiting] = await Promise.all([channelListingsDAL.page(scope.orgId, channel, {
    tab: showLeftOff ? "leftOff" : showProblems ? "problems" : tab,
    search: q,
    pages,
    listingId: search.listing ?? null,
  }), orgsDAL.getOrgSummary(scope.orgId), marketplace ? channelStockDAL.section(scope.orgId, channel) : null, marketplace ? platformListingDAL.waitingCount(scope.orgId, channel) : 0]);
  if (!data) notFound();
  const { page, detail } = data;
  const { label, read } = page;

  const base = ROUTES.org.channelListings(scope.orgId, page.channel);
  const hrefWith = (next: Partial<Record<keyof Search, string | null>>) => {
    const merged: Record<string, string | null> = {
      tab,
      q,
      more: pages > 1 ? String(pages) : null,
      listing: null,
      left: showLeftOff ? "1" : null,
      fix: showProblems ? "1" : null,
      ...next,
    };
    const qs = new URLSearchParams(Object.entries(merged).filter((e): e is [string, string] => !!e[1])).toString();
    return qs ? `${base}?${qs}` : base;
  };

  const rowsSoFar = page.counts.linked + page.counts.notLinked + page.counts.leftOff;
  const refused =
    read.state === READ_STATE.STOPPED &&
    (read.error === READ_ERROR.OTHER_SHOP || read.error === READ_ERROR.AUTH || read.error === READ_ERROR.DIFFERENT_ACCOUNT);
  const running = read.state === READ_STATE.RUNNING && !read.stalled;
  const firstRead = running && rowsSoFar === 0;
  const empty = read.state === READ_STATE.DONE && rowsSoFar === 0;
  const emptyText = q
    ? LISTINGS.noMatches
    : showLeftOff
      ? LISTINGS_SETTLE.leftOffEmpty
      : tab === "notLinked"
        ? LISTINGS_SETTLE.allSettled(label)
        : null;
  const showRows = !refused && !empty && !firstRead;
  const canRead = page.connected && !refused;
  const whatsapp = page.channel === SOCIAL_PLATFORM.WHATSAPP;
  const readFailed = whatsapp && read.state === READ_STATE.STOPPED && !refused;

  return (
    <div className="space-y-4">
      {!(whatsapp ? scope.features.socialSelling : scope.features.channels) && (
        <PlanBanner feature={whatsapp ? FEATURE.SOCIAL_SELLING : FEATURE.CHANNELS} />
      )}
      {waiting > 0 && (
        <div className="flex flex-col gap-2 rounded-card bg-info/10 p-3 text-sm md:flex-row md:items-center md:justify-between">
          <p className="font-semibold">{PUBLISH.bar(waiting)}</p>
          <LockedAction feature={FEATURE.CHANNELS} label={LISTING.reviewAndPublish} size="sm" className="min-h-10 self-start md:self-auto">
            <Button asChild size="sm" className="min-h-10 self-start md:self-auto">
              <Link href={ROUTES.org.channelPublish(scope.orgId, channel)}>{LISTING.reviewAndPublish}</Link>
            </Button>
          </LockedAction>
        </div>
      )}
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <PageHeader help="channels" title={whatsapp ? WHATSAPP_SETTLE.title : LISTINGS.title(label)} />
        {canRead && !running && <ReadAgainButton orgId={scope.orgId} channel={page.channel} />}
        {!canRead && (
          <Button asChild variant="outline" className="min-h-10 w-full md:w-auto">
            <Link href={ROUTES.org.channels(scope.orgId)}>{LISTINGS.goToChannels}</Link>
          </Button>
        )}
      </div>

      <ReadProgressRefresher orgId={scope.orgId} channel={page.channel} label={label} read={read} hasRows={rowsSoFar > 0} running={running} />

      {whatsapp && <p className="text-sm text-muted-foreground">{WHATSAPP_SETTLE.intro}</p>}
      {whatsapp && firstRead && <p className="text-sm text-muted-foreground" aria-live="polite">{WHATSAPP_SETTLE.firstRead(read.done ?? 0)}</p>}
      {readFailed && <p className="rounded-card bg-warning/10 p-3 text-sm">{WHATSAPP_SETTLE.readFailed}</p>}
      {page.settle?.state === SETTLE_STATE.PUSHING && <p className="text-sm text-muted-foreground" aria-live="polite">{WHATSAPP_SETTLE.updating}</p>}
      {page.settle?.state === SETTLE_STATE.DONE && page.settle.refused > 0 && (
        <p className="rounded-card bg-warning/10 p-3 text-sm">{WHATSAPP_SETTLE.partial(page.settle.sent, page.settle.refused)}</p>
      )}

      {empty && <p className="rounded-card border bg-card p-4 text-sm text-muted-foreground">{LISTINGS.empty(label)}</p>}

      {firstRead && (
        <div className="flex flex-col gap-2" aria-hidden>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-card" />
          ))}
        </div>
      )}

      {/* Stock sync sits above the listings it keeps right (inventory-sync ux.md). */}
      {stock && showRows && <StockSyncSection orgId={scope.orgId} section={stock.section} locations={stock.locations} />}

      {showRows && (
        <>
          <form action={base} method="get" className="flex gap-2">
            <input type="hidden" name="tab" value={tab} />
            <Input name="q" type="search" defaultValue={q ?? ""} placeholder={LISTINGS.search} aria-label={LISTINGS.search} />
          </form>

          <nav className="flex gap-2" aria-label={LISTINGS.title(label)}>
            {(["linked", "notLinked"] as const).map((t) => (
              <Button key={t} asChild variant={t === tab ? "default" : "outline"} className="min-h-10 flex-1 md:flex-none">
                <Link href={hrefWith({ tab: t, more: null, left: null, fix: null })} aria-current={t === tab ? "page" : undefined} scroll={false}>
                  {t === "linked" ? LISTINGS.tabLinked(page.counts.linked) : LISTINGS.tabNotLinked(page.counts.notLinked)}
                </Link>
              </Button>
            ))}
          </nav>

          {tab === "linked" && (page.counts.problems > 0 || showProblems) && (
            <Button asChild variant={showProblems ? "secondary" : "outline"} size="sm" className="min-h-10 self-start text-warning">
              <Link href={hrefWith({ fix: showProblems ? null : "1", more: null })} aria-pressed={showProblems} scroll={false}>
                {PROBLEMS.filter(page.counts.problems)}
              </Link>
            </Button>
          )}

          {tab === "notLinked" && (
            <Button asChild variant={showLeftOff ? "secondary" : "ghost"} size="sm" className="self-start">
              <Link href={hrefWith({ left: showLeftOff ? null : "1", more: null })} aria-pressed={showLeftOff} scroll={false}>
                {LISTINGS_SETTLE.showLeftOff(page.counts.leftOff)}
              </Link>
            </Button>
          )}

          <div className="flex flex-col gap-1 text-xs text-muted-foreground">
            <p>{LISTINGS.lastReported(label)}</p>
            {page.channel === CHANNEL.FLIPKART && <p>{LISTINGS.flipkartUngrouped}</p>}
            {whatsapp && Object.keys(page.groups).length > 0 && <p>{WHATSAPP_SETTLE.groupHint}</p>}
          </div>

          {/* Listings that look like one item, and picking them by hand (family-merge D6). */}
          {tab === "notLinked" && !showLeftOff && !picking && page.sameItem.map((s) => (
            <SameItemCard key={s.listingIds.join(",")} orgId={scope.orgId} channel={page.channel} listingIds={s.listingIds} titles={s.titles} />
          ))}
          {tab === "notLinked" && !showLeftOff && !picking && page.counts.notLinked >= 2 && (
            <Button asChild variant="outline" size="sm" className="min-h-10 self-start">
              <Link href={hrefWith({ pick: "1", listing: null })} scroll={false}>
                {GROUP.groupListings}
              </Link>
            </Button>
          )}

          {picking ? (
            <GroupPicker orgId={scope.orgId} listings={page.listings} cancelHref={hrefWith({ pick: null })} />
          ) : page.listings.length === 0 ? (
            emptyText && <p className="rounded-card border bg-card p-4 text-sm text-muted-foreground">{emptyText}</p>
          ) : (
            <ListingList
              orgId={scope.orgId}
              shopName={org?.name ?? ""}
              channel={page.channel}
              label={label}
              listings={page.listings}
              hrefFor={(id) => hrefWith({ listing: id })}
              from={hrefWith({})}
              groups={page.groups}
              firstFamily={page.firstFamily}
            />
          )}

          {page.hasMore && (
            <Button asChild variant="outline" className="min-h-10 w-full">
              <Link href={hrefWith({ more: String(pages + 1) })} scroll={false}>
                {LISTINGS.showMore}
              </Link>
            </Button>
          )}
        </>
      )}

      {showRows && page.settle?.state === SETTLE_STATE.OPEN && page.connected && scope.features.socialSelling && (
        <WhatsAppDone orgId={scope.orgId} counts={page.counts} />
      )}

      {detail && (
        <ListingDetailsPanel orgId={scope.orgId} channel={page.channel} label={label} detail={detail} closeHref={hrefWith({})} />
      )}
    </div>
  );
}
