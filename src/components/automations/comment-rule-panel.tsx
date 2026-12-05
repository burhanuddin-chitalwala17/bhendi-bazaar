"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { CommentRuleFields } from "./comment-rule-fields";
import { COMMENT_RULES_COPY as COPY } from "./comment-rules-copy";
import type { useCommentRule } from "./useCommentRule";

type Rule = ReturnType<typeof useCommentRule>;

/** Whether the post's rule will answer: a rule made, or a product named to make it, and not paused. */
export function commentRuleOn(rule: Rule, productCount: number): boolean {
  return !(productCount === 0 && rule.rule === null) && !rule.settings.paused;
}

/**
 * The composer's Comment-to-DM panel (ux "Composer panel"; R1, Q12): folded with its state, open with the keyword,
 * the DM and the public reply. Hidden unless the post goes to the Instagram feed; with no product and no rule yet it
 * is off, and switching it on says why. Its rule's state is `useCommentRule`, held by the composer.
 */
export function CommentRulePanel({
  rule,
  commentable,
  productNames,
  productKey,
}: {
  rule: Rule;
  commentable: boolean;
  productNames: readonly string[];
  /** Changes when the post's products do, so a saved rule takes them again (decisions Q21). */
  productKey: string;
}) {
  const id = useId();
  const [opened, setOpen] = useState(false);
  // A refused or failed save opens the panel, so what Schedule points at is on screen.
  const open = opened || !rule.valid || rule.failed;
  const [explain, setExplain] = useState(false);
  const { settings, change, touch } = rule;
  const noProduct = productNames.length === 0 && rule.rule === null;
  const on = commentRuleOn(rule, productNames.length);

  const seen = useRef(productKey);
  useEffect(() => {
    if (seen.current === productKey) return;
    seen.current = productKey;
    touch();
  }, [productKey, touch]);

  if (!commentable) return null;
  const summary = noProduct ? COPY.noProduct : on ? COPY.onLine(settings.keyword) : COPY.off;

  return (
    <section id="composer-comment-rule" className="space-y-3">
      <Button
        type="button"
        variant="ghost"
        className="h-auto w-full justify-start whitespace-normal px-0 text-left"
        aria-expanded={open}
        aria-controls={`${id}-body`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="flex-1">
          <span className="block text-title">{COPY.title}</span>
          <span className="block text-small text-muted-foreground">{summary}</span>
        </span>
        <Icon name={open ? "collapse" : "expand"} />
      </Button>
      {open && (
        <div id={`${id}-body`} className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={`${id}-on`}>{COPY.switchLabel}</Label>
            <Switch
              id={`${id}-on`}
              checked={on}
              onCheckedChange={(next) => {
                if (noProduct) setExplain(next);
                else change({ paused: !next });
              }}
            />
          </div>
          {noProduct && explain && <p className="text-small text-muted-foreground">{COPY.noProductExplain}</p>}
          {!noProduct && (
            <>
              <p className="text-small text-muted-foreground">{COPY.forThisPost}</p>
              <CommentRuleFields rule={rule} productNames={productNames} />
            </>
          )}
        </div>
      )}
    </section>
  );
}
