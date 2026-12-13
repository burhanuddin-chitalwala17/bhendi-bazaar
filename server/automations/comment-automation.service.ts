import { CHECKOUT_LINK_SOURCE } from "@server/cart/checkout-link.types";
import { checkoutLinkService } from "@server/cart/checkout-link.service";
import { productService } from "@server/catalog/product.service";
import { conversationSources } from "@server/channels/conversation-source.service";
import { socialOwners } from "@server/channels/social-owners.service";
import { inboxSendService } from "@server/inbox/inbox-send.service";
import { PRODUCT_CONTEXT_SOURCE } from "@server/inbox/inbox.types";
import type { PrivateReplyRefusal } from "@server/inbox/inbox-send.types";
import { postService } from "@server/social/post.service";
import { appUrl } from "@server/shared/app-url";
import { DomainError } from "@server/shared/domain-error";
import { ROUTES } from "@server/shared/routes";
import type { FactOf } from "@server/shared/social-events/facts";
import { PermanentFactError } from "@server/shared/social-events/sinks";
import { AUTOMATIONS_COPY } from "./automations-copy";
import { COMMENT_MATCH_OUTCOME, COMMENT_MATCH_REASON, type DmProduct } from "./automations.types";
import { commentMatchRepository } from "./comment-match.repository";
import { commentRuleRepository, type CommentRuleRow } from "./comment-rule.repository";
import { composeCommentDm, matchesKeyword } from "./comment-rules";
import { productAnswers } from "./product-answer.service";

/** Comment-to-DM (social-selling/comment-automations D4; R3–R8): a keyword comment is claimed once and answered by one private reply through the inbox. */

type Comment = FactOf<"comment">;

const REFUSAL_REASON: Record<Exclude<PrivateReplyRefusal, "closed" | "not-here">, string> = {
  "not-ready": COMMENT_MATCH_REASON.NOT_READY,
  taken: COMMENT_MATCH_REASON.ALREADY_ANSWERED,
};

/** The post's own rule, else the shop-wide one (Q1); a paused post rule still stands in front of it. */
async function ruleFor(orgId: string, postId: string | null): Promise<CommentRuleRow | null> {
  const own = postId ? await commentRuleRepository.forPost(orgId, postId) : null;
  return own ?? (await commentRuleRepository.shopWide(orgId));
}

/** Each product still sold, with a checkout link where one can be made (R8, Q4). Archived ones are dropped. */
async function productsFor(orgId: string, rule: CommentRuleRow, dmKey: string): Promise<DmProduct[]> {
  const named = await productService.forMessage(orgId, rule.productIds);
  return await Promise.all(
    named
      .filter((product) => !product.archived)
      .map(async (product) => ({
        name: product.name,
        buyUrl: await buyUrl(orgId, product.id, dmKey),
        pageUrl: `${appUrl()}${ROUTES.product(product.slug)}`,
      })),
  );
}

/**
 * A link refused (held by an auction, the shop closed for sale) leaves the product's page, which says why. Made for
 * the DM's own key, so the inbox finds the orders its links became (inbox-core Q31).
 */
async function buyUrl(orgId: string, productId: string, dmKey: string): Promise<string | null> {
  try {
    const link = await checkoutLinkService.create({
      orgId,
      items: [{ productId, quantity: 1 }],
      source: CHECKOUT_LINK_SOURCE.AUTOMATIC,
      sourceRef: dmKey,
    });
    return link.url;
  } catch (error) {
    if (error instanceof DomainError) return null;
    throw error;
  }
}

async function answer(orgId: string, selfIds: readonly string[], comment: Comment): Promise<void> {
  // Replies within a thread and the shop's own comments are never answered (R6).
  if (comment.parentId || !comment.mediaId || selfIds.includes(comment.personKey)) return;
  const post = await postService.byPlatformPost(orgId, comment.mediaId);
  const rule = await ruleFor(orgId, post?.id ?? null);
  if (!rule || rule.paused || !matchesKeyword(comment.text, rule.keyword)) return;

  const claim = await commentMatchRepository.claim({
    orgId,
    ruleId: rule.id,
    commentId: comment.commentId,
    personKey: comment.personKey,
    postId: post?.id ?? null,
    mediaId: comment.mediaId,
  });
  if (claim.kind !== "send") return;
  try {
    await sendFor(orgId, comment, rule, claim.matchId, claim.resumed);
  } catch (error) {
    // Gives the person's place back, so the drain's retry claims afresh; the inbox's key keeps one DM (R5).
    await commentMatchRepository.release(orgId, claim.matchId);
    throw error;
  }
}

async function sendFor(orgId: string, comment: Comment, rule: CommentRuleRow, matchId: string, resumed: boolean): Promise<void> {
  // Checked before any link is made; a resumed claim asks the inbox, which may have queued it already (R6).
  const closesAt = conversationSources.privateReplyClosesAt(comment.platform, comment.occurredAt);
  if (!resumed && closesAt && closesAt.getTime() <= Date.now()) {
    return void (await commentMatchRepository.settle(orgId, matchId, COMMENT_MATCH_OUTCOME.TOO_LATE, null));
  }

  const dmKey = `comment:${comment.commentId}`;
  const products = await productsFor(orgId, rule, dmKey);
  // The DM named products and every one is gone: the shop's words alone would promise a link (R8, Q4).
  if (rule.productIds.length > 0 && products.length === 0) {
    return void (await commentMatchRepository.settle(orgId, matchId, COMMENT_MATCH_OUTCOME.NOTHING_TO_SEND, COMMENT_MATCH_REASON.PRODUCTS_GONE));
  }

  const reply = await inboxSendService.privateReplyAutomatic({
    orgId,
    platform: comment.platform,
    commentId: comment.commentId,
    key: dmKey,
    text: composeCommentDm(rule.messageTemplate, products),
  });
  switch (reply.outcome) {
    case "queued":
      await commentMatchRepository.sent(orgId, matchId, reply.reply.message.id);
      // The DM is now about the rule's products, so "price?" there is answered (product-answers D1).
      const inView = await productAnswers.liveProducts(orgId, rule.productIds);
      if (inView.length > 0) await productAnswers.remember(orgId, reply.reply.conversationId, { productIds: inView, source: PRODUCT_CONTEXT_SOURCE.COMMENT_DM });
      break;
    case "closed":
      return void (await commentMatchRepository.settle(orgId, matchId, COMMENT_MATCH_OUTCOME.TOO_LATE, null));
    case "not-here":
      // The inbox's sink runs first (A-D7): a comment it did not store will not appear, so the event dies rather than stall the drain.
      throw new PermanentFactError("comment-automations: the comment is not in the inbox");
    default:
      return void (await commentMatchRepository.settle(orgId, matchId, COMMENT_MATCH_OUTCOME.FAILED, REFUSAL_REASON[reply.outcome]));
  }

  if (rule.publicReply) {
    await inboxSendService.publicReplyAutomatic({
      orgId,
      platform: comment.platform,
      commentId: comment.commentId,
      key: `comment-public:${comment.commentId}`,
      text: rule.publicReplyText ?? AUTOMATIONS_COPY.publicReply,
    });
  }
}

export const commentAutomation = {
  /** The `comment` sink (D4): idempotent on each comment's id, since a drain may hand it again. */
  async comments(facts: ReadonlyArray<Comment>): Promise<void> {
    const owners = await socialOwners.of([...new Set(facts.map((fact) => fact.connectionId))]);
    for (const fact of facts) {
      // A connection that does not exist is the inbox sink's to report; it ran first.
      const owner = owners.get(fact.connectionId);
      if (owner) await answer(owner.orgId, owner.selfIds, fact);
    }
  },

  /** Meta asked us to forget the person (meta-foundation R7). */
  async forgetPerson(personKey: string): Promise<void> {
    await commentMatchRepository.forgetPerson(personKey);
  },
};
