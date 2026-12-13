import Link from "next/link";

import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { PageTabs } from "@/components/shared/page-tabs";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { Button } from "@/components/ui/button";
import { PostsList, PostsWaitingNote, type PostRowGroup, type PostRowView } from "@/components/social/posts-list";
import { PLACE_COPY, POSTS_COPY } from "@/components/social/social-copy";
import { dayWords } from "@/components/social/post-view";
import { postsDAL } from "@/data-access-layer/org/posts.dal";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { POST_TAB, type PostTab } from "@server/social/post.types";
import { indiaWeekStart } from "@server/shared/india-time";
import { ROUTES } from "@server/shared/routes";

export const metadata = { title: ORG_PAGE_TITLES.posts, robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const TABS = [POST_TAB.SAVED, POST_TAB.SCHEDULED, POST_TAB.PUBLISHED, POST_TAB.FAILED] as const;
const FOLDED = [POST_TAB.DRAFTS, POST_TAB.CANCELLED] as const;
const DAY_MS = 86_400_000;

/** "This week", "Last week", "Week of 9 Nov" (ux.md Many items): the IST Monday the read model gave each row. */
function weekHeading(week: string | null, now: Date): string {
  const thisWeek = indiaWeekStart(now);
  if (!week || week === thisWeek) return POSTS_COPY.thisWeek;
  if (week === indiaWeekStart(new Date(now.getTime() - 7 * DAY_MS))) return POSTS_COPY.lastWeek;
  return POSTS_COPY.weekOf(dayWords(`${week}T12:00:00.000Z`));
}

/** The Posts page (post-composer ux.md "State matrix — Posts page"; spec R8, R11). */
export default async function PostsPage({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: SearchParams }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  const raw = await searchParams;
  const newPost = (
    <Button asChild>
      <Link href={ROUTES.org.newPost(scope.orgId)} prefetch={false}>
        {POSTS_COPY.newPost}
      </Link>
    </Button>
  );
  const header = <PageHeader help="posts" title={POSTS_COPY.title} description={POSTS_COPY.hint} actions={newPost} />;
  const firstUse = (
    <EmptyState title={POSTS_COPY.firstUseTitle} description={POSTS_COPY.firstUseBody} action={{ label: POSTS_COPY.newPost, href: ROUTES.org.newPost(scope.orgId) }} />
  );

  // Without Social selling the page stays, under its lock (ux-patterns §8).
  if (!scope.features.socialSelling) {
    return (
      <div className="space-y-4">
        <PlanBanner feature={FEATURE.SOCIAL_SELLING} />
        {header}
        {firstUse}
      </div>
    );
  }

  const { counts, waiting, context } = await postsDAL.overview(scope.orgId);
  const total = TABS.reduce((n, t) => n + counts[t], 0) + counts[POST_TAB.DRAFTS] + counts[POST_TAB.CANCELLED];
  if (total === 0) {
    return (
      <div className="space-y-4">
        {header}
        {firstUse}
      </div>
    );
  }

  const asked = one(raw.tab) as PostTab | undefined;
  const tab: PostTab = asked && ([...TABS, ...FOLDED] as readonly string[]).includes(asked) ? asked : counts.saved > 0 ? POST_TAB.SAVED : POST_TAB.SCHEDULED;
  const after = one(raw.after) ?? null;
  const page = await postsDAL.page(scope.orgId, tab, after);
  const now = new Date();

  // Saved shows only while it holds a post; its count shows once the place is connected, when it needs the shop.
  const shownTabs = TABS.filter((t) => t !== POST_TAB.SAVED || counts.saved > 0 || tab === POST_TAB.SAVED);
  const offered = waiting.reduce((n, w) => n + (context.connected[w.kind] ? w.posts : 0), 0);
  const tabCount = (t: PostTab) => (t === POST_TAB.FAILED ? counts.failed : t === POST_TAB.SAVED ? offered : 0);
  const waitingLines = [
    ...waiting
      .filter((w) => !context.connected[w.kind])
      .reduce((byPlatform, w) => byPlatform.set(PLACE_COPY[w.kind].platform, (byPlatform.get(PLACE_COPY[w.kind].platform) ?? 0) + w.posts), new Map<string, number>()),
  ].map(([platform, posts]) => ({ platform, posts }));

  let body;
  if (!page) {
    body = <ErrorState description={POSTS_COPY.loadError} action={{ label: POSTS_COPY.tryAgain, href: ROUTES.org.posts(scope.orgId, tab) }} />;
  } else if (page.rows.length === 0) {
    const empty = (POSTS_COPY.empty as Record<string, string>)[tab] ?? POSTS_COPY.empty.scheduled;
    body = <EmptyState title={empty} description={POSTS_COPY.hint} action={{ label: POSTS_COPY.newPost, href: ROUTES.org.newPost(scope.orgId) }} />;
  } else {
    const rows: PostRowView[] = page.rows.map((r) => ({ ...r, thumb: r.firstMediaId ? (page.thumbs[r.firstMediaId] ?? null) : null }));
    const groups: PostRowGroup[] = [];
    for (const row of rows) {
      const heading = tab === POST_TAB.PUBLISHED ? weekHeading(row.week, now) : null;
      const last = groups.at(-1);
      if (last && last.heading === heading) last.rows.push(row);
      else groups.push({ heading, rows: [row] });
    }
    body = <PostsList orgId={scope.orgId} tab={tab} groups={groups} connected={context.connected} draftHref={tab === POST_TAB.DRAFTS} />;
  }

  const folded = (t: PostTab, label: string) => (
    <Button asChild variant="ghost" className="h-auto w-full justify-start whitespace-normal">
      <Link href={ROUTES.org.posts(scope.orgId, t)} prefetch={false}>
        {label}
      </Link>
    </Button>
  );

  return (
    <div className="space-y-4 pb-24 md:pb-0">
      {header}
      <PageTabs
        label={POSTS_COPY.tabsLabel}
        current={(FOLDED as readonly string[]).includes(tab) ? POST_TAB.SCHEDULED : tab}
        tabs={shownTabs.map((t) => ({ key: t, label: POSTS_COPY.tabs[t], href: ROUTES.org.posts(scope.orgId, t), count: tabCount(t) }))}
      />
      {tab === POST_TAB.SAVED && <PostsWaitingNote orgId={scope.orgId} lines={waitingLines} />}
      {tab === POST_TAB.SCHEDULED && counts.drafts > 0 && folded(POST_TAB.DRAFTS, POSTS_COPY.drafts(counts.drafts))}
      {(FOLDED as readonly string[]).includes(tab) && folded(POST_TAB.SCHEDULED, POSTS_COPY.tabs.scheduled)}
      {body}
      {page?.nextCursor && (
        <Button asChild variant="outline" className="w-full">
          <Link href={ROUTES.org.posts(scope.orgId, tab, page.nextCursor)} prefetch={false}>
            {POSTS_COPY.more}
          </Link>
        </Button>
      )}
      {tab === POST_TAB.SCHEDULED && counts.cancelled > 0 && folded(POST_TAB.CANCELLED, POSTS_COPY.cancelled)}
    </div>
  );
}
