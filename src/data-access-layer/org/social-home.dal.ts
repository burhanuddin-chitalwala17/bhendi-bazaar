import { autoReplyService } from "@server/automations/auto-reply.service";
import { whatsAppSendService } from "@server/campaigns/whatsapp-send.service";
import type { MonthSpendDTO } from "@server/campaigns/campaigns.types";
import type { InstagramCardDTO, WhatsAppCardDTO } from "@server/channels/channel-connection.types";
import { inboxRead } from "@server/inbox/inbox-read.service";
import type { InboxCountsDTO } from "@server/inbox/inbox-view.types";
import { postsRead } from "@server/social/posts.read";
import type { PostWaitingDTO, PostWeekDTO } from "@server/social/post.types";
import { channelsDAL } from "../channels.dal";

/** A figure slower than this is left out rather than holding Home (social-home D1, the Hazard). */
export const FIGURE_MS = 800;

/** Each owner's own figure, or null when it failed or was slow: ux Partial leaves it out, never shows 0. */
export interface SocialHomeFigures {
  connections: { instagram: InstagramCardDTO | null; whatsapp: WhatsAppCardDTO | null } | null;
  inbox: InboxCountsDTO | null;
  answered: number | null;
  posts: PostWeekDTO | null;
  waiting: PostWaitingDTO[] | null;
  spend: MonthSpendDTO | null;
}

async function figure<T>(label: string, read: () => Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      console.error(`[Home] social ${label} took over ${FIGURE_MS} ms`);
      resolve(null);
    }, FIGURE_MS);
  });
  try {
    return await Promise.race([read(), slow]);
  } catch (error) {
    console.error(`[Home] social ${label} read failed:`, error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const socialHomeDAL = {
  /** The Home card asks each owning domain for its one figure, all at once (D1, R6). */
  async figures(orgId: string, now: Date = new Date()): Promise<SocialHomeFigures> {
    const [connections, inbox, answered, posts, waiting, spend] = await Promise.all([
      figure("connections", async () => {
        const overview = await channelsDAL.overview(orgId, now);
        return { instagram: overview.instagram, whatsapp: overview.whatsapp };
      }),
      figure("inbox", () => inboxRead.counts(orgId)),
      figure("answered", () => autoReplyService.answeredThisWeek(orgId, now)),
      figure("posts", () => postsRead.week(orgId, now)),
      figure("waiting posts", () => postsRead.waiting(orgId)),
      figure("spend", () => whatsAppSendService.spendThisMonth(orgId, now)),
    ]);
    return { connections, inbox, answered, posts, waiting, spend };
  },
};
