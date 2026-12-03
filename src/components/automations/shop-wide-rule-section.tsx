"use client";

import { useCallback, useId } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_KEYWORD, type ShopWideRuleDTO } from "@server/automations/automations.types";
import { CommentRuleFields } from "./comment-rule-fields";
import { COMMENT_RULES_COPY as COPY } from "./comment-rules-copy";
import { commentRulesApiClient } from "./commentRulesApiClient";
import { useCommentRule } from "./useCommentRule";

/**
 * Auto-replies' "Comments on any post" (ux journey 4; R2, A3): off until the shop turns it on, which makes the one
 * shop-wide rule; off again is paused, so its words stay (Q1). It names no products (decisions Q22).
 */
export function ShopWideRuleSection({ orgId, initial }: { orgId: string; initial: ShopWideRuleDTO }) {
  const id = useId();
  const router = useRouter();
  const onStale = useCallback(() => {
    toast.error(COPY.stale);
    router.refresh();
  }, [router]);
  const rule = useCommentRule(
    initial.rule,
    { keyword: DEFAULT_KEYWORD, messageTemplate: initial.suggested, publicReply: false, publicReplyText: null, paused: true },
    (input) => commentRulesApiClient.saveShopWide(orgId, input),
    onStale,
  );
  const on = !rule.settings.paused;
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`${id}-on`} className="text-title">
          {COPY.shopWideTitle}
        </Label>
        <Switch id={`${id}-on`} checked={on} onCheckedChange={(next) => rule.change({ paused: !next })} />
      </div>
      <p className="text-small text-muted-foreground">{COPY.shopWideLine}</p>
      {on && <CommentRuleFields rule={rule} productNames={[]} />}
    </section>
  );
}
