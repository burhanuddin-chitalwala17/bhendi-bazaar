import { FACT_PLATFORMS } from "@server/shared/social-events/facts";
import { INBOX_FILTER, type InboxCountsDTO, type InboxFilter, type InboxPlatform, type InboxTabDTO } from "@server/inbox/inbox-view.types";

/** `filter=all` in the address: every conversation in the tab, chosen over the Needs you default. */
export const ALL_FILTER = "all";

const FILTERS = Object.values(INBOX_FILTER) as readonly string[];

/**
 * Which tab opens (ux journey 1): the one asked for; else the first with something needing the shop,
 * else the first with something unread, else the first.
 */
export function pickTab(tabs: readonly InboxTabDTO[], counts: InboxCountsDTO, asked: string | undefined): InboxPlatform | null {
  const platforms = tabs.map((t) => t.platform);
  if (asked && (FACT_PLATFORMS as readonly string[]).includes(asked) && platforms.includes(asked as InboxPlatform)) return asked as InboxPlatform;
  const count = (p: InboxPlatform) => counts.platforms.find((c) => c.platform === p);
  return platforms.find((p) => (count(p)?.needsYou ?? 0) > 0) ?? platforms.find((p) => (count(p)?.unread ?? 0) > 0) ?? platforms[0] ?? null;
}

/** Which filter shows: the one asked for, else Needs you when anything in the tab needs the shop (ux journey 1). */
export function pickFilter(asked: string | undefined, needsYou: number): InboxFilter | undefined {
  if (asked === ALL_FILTER) return undefined;
  if (asked && FILTERS.includes(asked)) return asked as InboxFilter;
  return needsYou > 0 ? INBOX_FILTER.NEEDS_YOU : undefined;
}
