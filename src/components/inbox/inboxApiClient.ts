import { apiRequest } from "@/lib/api-client";
import { ApiError } from "@/lib/api-error";
import type { ConversationPageDTO, InboxChangesDTO, InboxCountsDTO, InboxFilter, InboxPlatform, ThreadDTO } from "@server/inbox/inbox-view.types";

type Cursors = { after: string; messagesAfter: string | null };
const qs = (params: Record<string, string | undefined>) =>
  new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined)).toString();

/** The inbox's reads (inbox-core unit 2). `changes` answers null on a 304: nothing changed since the cursor. */
export const inboxApiClient = {
  list(orgId: string, query: { platform: InboxPlatform; filter?: InboxFilter; q?: string; cursor?: string }) {
    return apiRequest<ConversationPageDTO & { after: string }>(`/api/org/${orgId}/inbox/conversations?${qs(query)}`);
  },
  thread(orgId: string, id: string, before?: string) {
    return apiRequest<ThreadDTO & Cursors>(`/api/org/${orgId}/inbox/conversations/${id}?${qs({ before })}`);
  },
  markRead(orgId: string, id: string, seenThrough: string) {
    return apiRequest<{ unread: boolean }>(`/api/org/${orgId}/inbox/conversations/${id}/read`, { method: "POST", body: { seenThrough } });
  },
  counts(orgId: string) {
    return apiRequest<InboxCountsDTO>(`/api/org/${orgId}/inbox/counts`);
  },
  /** Where a message's file is played or opened from (D2): fetched through the platform on open. */
  mediaUrl(orgId: string, messageId: string) {
    return `/api/org/${orgId}/inbox/messages/${messageId}/media`;
  },
  /** A 304 (nothing changed since the cursor, the usual answer) arrives as an ApiError, read here as null. */
  async changes(orgId: string, cursors: { after: string; conversationId?: string; messagesAfter?: string }): Promise<InboxChangesDTO | null> {
    try {
      return await apiRequest<InboxChangesDTO>(`/api/org/${orgId}/inbox/changes?${qs(cursors)}`, { cache: "no-store" });
    } catch (error) {
      if (error instanceof ApiError && error.status === 304) return null;
      throw error;
    }
  },
};
