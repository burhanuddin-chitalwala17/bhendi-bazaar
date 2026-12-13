import { postService } from "@server/social/post.service";
import { CONVERSATION_KIND, type ConversationKind } from "./inbox.types";
import type { ThreadPostDTO } from "./inbox-view.types";

/** The post a comment thread opens with (inbox-core ux "Comment thread"; Q29), read through social. */
export const inboxPost = {
  /** Null for a DM, a comment with no post named, or a post made in the platform's own app. */
  async of(orgId: string, conversation: { kind: ConversationKind; postRef: string | null }): Promise<ThreadPostDTO | null> {
    if (conversation.kind !== CONVERSATION_KIND.COMMENT || !conversation.postRef) return null;
    return await postService.onPlatform(orgId, conversation.postRef);
  },
};
