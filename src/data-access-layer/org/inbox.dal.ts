import { adminOrgService } from "@server/catalog/org.service";
import { inboxPrivacy } from "@server/inbox/inbox-privacy.service";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { inboxDetails } from "@server/inbox/inbox-details.service";
import { inboxPost } from "@server/inbox/inbox-post.service";
import type { ShareableRequestDTO, SupportShareDTO } from "@server/inbox/inbox-privacy.types";
import type {
  ConversationDetailsDTO,
  ConversationPageDTO,
  InboxCountsDTO,
  InboxFilter,
  InboxPlatform,
  InboxTabDTO,
  ThreadDTO,
  ThreadPostDTO,
} from "@server/inbox/inbox-view.types";
import { requestService } from "@server/requests/request.service";
import { SHOP_STATE } from "@server/requests/request.types";
import { isDomainError } from "@server/shared/domain-error";

export type InboxListView = ConversationPageDTO & { after: string };
export type InboxThreadView = ThreadDTO & { after: string; messagesAfter: string | null };

/** What the inbox's pages read (inbox-core unit 5). A failed list costs the list, not the page. */
export const inboxDAL = {
  async overview(orgId: string): Promise<{ tabs: InboxTabDTO[]; counts: InboxCountsDTO; readAt: number }> {
    const readAt = Date.now();
    const [tabs, counts] = await Promise.all([inboxRead.tabs(orgId), inboxRead.counts(orgId)]);
    return { tabs, counts, readAt };
  },

  /** The tab's first page and the cursor to poll from; null when the read failed. */
  async firstPage(orgId: string, platform: InboxPlatform, filter: InboxFilter | undefined): Promise<InboxListView | null> {
    try {
      // The cursor first, so a change made while the page is read reaches the poll too (D11).
      const { after } = await inboxRead.cursors(orgId);
      return { ...(await inboxRead.list(orgId, { platform, filter })), after };
    } catch (error) {
      console.error("[Inbox] list read failed:", error instanceof Error ? error.name : error);
      return null;
    }
  },

  /** A thread with its cursors; null when it is not this shop's. */
  async thread(orgId: string, conversationId: string): Promise<InboxThreadView | null> {
    try {
      const cursors = await inboxRead.cursors(orgId, conversationId);
      return { ...(await inboxRead.thread(orgId, conversationId)), ...cursors };
    } catch (error) {
      if (isDomainError(error) && error.status === 404) return null;
      throw error;
    }
  },

  /** The details panel's products, orders and offers line (Q28, Q30); empty on a failed read, so the thread still opens. */
  async details(orgId: string, conversationId: string): Promise<ConversationDetailsDTO> {
    try {
      return await inboxDetails.of(orgId, conversationId);
    } catch (error) {
      console.error("[Inbox] details read failed:", error instanceof Error ? error.name : error);
      return { products: [], orders: [], consent: null };
    }
  },

  /** The post a comment thread opens with (Q29); null on a failed read, which shows as a post made in the app. */
  async post(orgId: string, conversation: InboxThreadView["conversation"]): Promise<ThreadPostDTO | null> {
    try {
      return await inboxPost.of(orgId, conversation);
    } catch (error) {
      console.error("[Inbox] post read failed:", error instanceof Error ? error.name : error);
      return null;
    }
  },

  /** Each member's first name, so a reply shows who sent it (R3). */
  memberNames(orgId: string): Promise<Record<string, string>> {
    return adminOrgService.memberFirstNames(orgId);
  },

  shareOf(orgId: string, conversationId: string): Promise<SupportShareDTO | null> {
    return inboxPrivacy.shareOf(orgId, conversationId);
  },

  /** The shop's open requests a chat can be shared for; none on a failed read (the sheet then says to raise one). */
  async shareableRequests(orgId: string): Promise<ShareableRequestDTO[]> {
    try {
      const tickets = await requestService.forShop(orgId, { take: 25 });
      return tickets.filter((t) => t.state === SHOP_STATE.WITH_US).map((t) => ({ id: t.id, title: t.title }));
    } catch (error) {
      console.error("[Inbox] requests read failed:", error instanceof Error ? error.name : error);
      return [];
    }
  },
};
