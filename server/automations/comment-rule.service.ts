import { productService } from "@server/catalog/product.service";
import { shopDetailsService } from "@server/catalog/shop-details.service";
import { appUrl } from "@server/shared/app-url";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { ROUTES } from "@server/shared/routes";
import { postService } from "@server/social/post.service";
import type { AfterScheduleWrite, ScheduledPost } from "@server/social/after-schedule";
import { AUTOMATIONS_COPY } from "./automations-copy";
import { DEFAULT_KEYWORD, type CommentRuleDTO, type CommentRuleSaveInput, type ShopWideRuleDTO, type ShopWideRuleSaveInput } from "./automations.types";
import { commentRuleRepository, type CommentRuleRow, type RuleSettings } from "./comment-rule.repository";

/** A post's rule: made on by default when it is scheduled (D2, Q12), paused and resumed by the shop (D5, R9). */

export function toRuleDto(row: CommentRuleRow): CommentRuleDTO {
  return {
    id: row.id,
    postId: row.postId,
    keyword: row.keyword,
    messageTemplate: row.messageTemplate,
    paused: row.paused,
    publicReply: row.publicReply,
    publicReplyText: row.publicReplyText,
    version: row.version,
  };
}

export const commentRuleService = {
  /**
   * On by default (D2, Q12): a post buyers can comment on that names a product gets a rule, keyword SHOP, its
   * words pre-filled from the products still sold. The names are read here, outside schedule's transaction; the
   * write runs inside it, and a post that already has a rule keeps it (Q17).
   */
  async onScheduled(post: ScheduledPost): Promise<AfterScheduleWrite | null> {
    if (!post.commentable || post.productIds.length === 0) return null;
    const live = (await productService.forMessage(post.orgId, post.productIds)).filter((p) => !p.archived);
    const rule = {
      orgId: post.orgId,
      postId: post.postId,
      keyword: DEFAULT_KEYWORD,
      messageTemplate: AUTOMATIONS_COPY.defaultDm(live.map((p) => p.name)),
      productIds: post.productIds,
    };
    return async (tx) => {
      await commentRuleRepository.createForPostIfAbsent(tx, rule);
    };
  },

  /** Pause or Resume at the version the shop saw (D5): asking for what already is answers it; a stale one is 409. */
  async setPaused(orgId: string, ruleId: string, version: number, paused: boolean): Promise<CommentRuleDTO> {
    const changed = await commentRuleRepository.setPausedIfVersion(orgId, ruleId, version, paused);
    const current = await commentRuleRepository.find(orgId, ruleId);
    if (!current) throw new NotFoundError(AUTOMATIONS_COPY.ruleNotFound);
    if (changed || (current.version === version && current.paused === paused)) return toRuleDto(current);
    throw new ConflictError(AUTOMATIONS_COPY.stale);
  },

  /** The post's rule for the composer panel and the post's section; null before the first save or schedule. */
  async forPost(orgId: string, postId: string): Promise<CommentRuleDTO | null> {
    const row = await commentRuleRepository.forPost(orgId, postId);
    return row ? toRuleDto(row) : null;
  },

  /**
   * The panel's save (R1, decisions Q21): the first one makes the post's rule, later ones are compare-and-set on
   * `version`. Its products are the post's as stored, so the DM names what the post names.
   */
  async saveForPost(orgId: string, postId: string, input: CommentRuleSaveInput): Promise<CommentRuleDTO> {
    const post = await postService.get(orgId, postId);
    return await save(orgId, postId, input, post.productIds, () => commentRuleRepository.forPost(orgId, postId));
  },

  /** The shop-wide section (R2): its rule, or the words it would start with. */
  async shopWide(orgId: string): Promise<ShopWideRuleDTO> {
    const row = await commentRuleRepository.shopWide(orgId);
    if (!row) return { rule: null, suggested: AUTOMATIONS_COPY.shopWideDm(await storeUrlOf(orgId)), products: [] };
    // An archived product is never named (R8), so it is not shown as picked either; the next save drops it.
    const products = (await productService.forMessage(orgId, row.productIds)).filter((p) => !p.archived).map(({ id, name }) => ({ id, name }));
    return { rule: toRuleDto(row), suggested: row.messageTemplate, products };
  },

  /**
   * The shop-wide save (R2, decisions Q24): its products are the shop's pick, so an id that is not one of the shop's
   * own refuses the save; one archived since the pick is dropped (R8), so a retry cannot fail for ever. None picked
   * sends its words only (Q4).
   */
  async saveShopWide(orgId: string, input: ShopWideRuleSaveInput): Promise<CommentRuleDTO> {
    const ids = [...new Set(input.productIds)];
    const owned = await productService.forMessage(orgId, ids);
    if (owned.length !== ids.length) throw new DomainError(AUTOMATIONS_COPY.productNotYours, { field: "productIds" });
    const sold = owned.filter((p) => !p.archived).map((p) => p.id);
    return await save(orgId, null, input, sold, () => commentRuleRepository.shopWide(orgId));
  },
};

async function save(
  orgId: string,
  postId: string | null,
  input: CommentRuleSaveInput,
  productIds: readonly string[],
  current: () => Promise<CommentRuleRow | null>,
): Promise<CommentRuleDTO> {
  const settings: RuleSettings = {
    keyword: input.keyword,
    messageTemplate: input.messageTemplate,
    productIds,
    publicReply: input.publicReply,
    publicReplyText: input.publicReplyText && input.publicReplyText !== AUTOMATIONS_COPY.publicReply ? input.publicReplyText : null,
    paused: input.paused,
  };
  if (input.version === null) {
    if (!(await commentRuleRepository.createIfAbsent(orgId, postId, settings))) throw new ConflictError(AUTOMATIONS_COPY.stale);
  } else {
    const row = await current();
    if (!row) throw new NotFoundError(AUTOMATIONS_COPY.ruleNotFound);
    if (!(await commentRuleRepository.updateIfVersion(orgId, row.id, input.version, settings))) throw new ConflictError(AUTOMATIONS_COPY.stale);
  }
  const saved = await current();
  if (!saved) throw new NotFoundError(AUTOMATIONS_COPY.ruleNotFound);
  return toRuleDto(saved);
}

async function storeUrlOf(orgId: string): Promise<string | null> {
  try {
    return `${appUrl()}${ROUTES.store((await shopDetailsService.get(orgId)).handle)}`;
  } catch (error) {
    if (error instanceof NotFoundError) return null;
    throw error;
  }
}
