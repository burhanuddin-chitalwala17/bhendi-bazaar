"use client";

import { useCallback, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PostProductsField } from "@/components/social/post-products-field";
import { DEFAULT_KEYWORD, type ShopWideRuleDTO } from "@server/automations/automations.types";
import { CommentRuleFields } from "./comment-rule-fields";
import { COMMENT_RULES_COPY as COPY } from "./comment-rules-copy";
import { commentRulesApiClient } from "./commentRulesApiClient";
import { useCommentRule } from "./useCommentRule";

type Picked = ShopWideRuleDTO["products"];

/** The shop's own product search and its first page, read on the server (the composer's picker). */
export interface ShopWidePicker {
  searchPath: string;
  initial: Picked;
}

/**
 * Auto-replies' "Comments on any post" (ux journey 4; R2, A3): off until the shop turns it on, which makes the one
 * shop-wide rule; off again is paused, so its words stay (Q1). Its products are the shop's pick, or none (decisions Q24).
 */
export function ShopWideRuleSection({ orgId, initial, picker }: { orgId: string; initial: ShopWideRuleDTO; picker: ShopWidePicker }) {
  const id = useId();
  const router = useRouter();
  const onStale = useCallback(() => {
    toast.error(COPY.stale);
    router.refresh();
  }, [router]);
  const [products, setProducts] = useState(initial.products);
  // The version this pick was saved at; only a newer page read (after a 409) replaces it, as the hook does the words.
  const [held, setHeld] = useState(initial.rule?.version ?? -1);
  if (initial.rule && initial.rule.version > held) {
    setHeld(initial.rule.version);
    setProducts(initial.products);
  }
  // Read when the save runs, so a queued save carries the latest pick.
  const picked = useRef(products);
  picked.current = products;
  const rule = useCommentRule(
    initial.rule,
    { keyword: DEFAULT_KEYWORD, messageTemplate: initial.suggested, publicReply: false, publicReplyText: null, paused: true },
    async (input) => {
      const saved = await commentRulesApiClient.saveShopWide(orgId, { ...input, productIds: picked.current.map((p) => p.id) });
      setHeld((v) => Math.max(v, saved.rule.version));
      return saved;
    },
    onStale,
  );
  const pick = (next: Picked) => {
    setProducts(next);
    picked.current = next;
    rule.change({});
  };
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
      {on && (
        <>
          <CommentRuleFields rule={rule} productNames={products.map((p) => p.name)} />
          <div className="space-y-2">
            <p className="text-small font-semibold">{COPY.shopWideProducts}</p>
            {products.length === 0 && <p className="text-small text-muted-foreground">{COPY.shopWideNoProducts}</p>}
            <PostProductsField value={products} onChange={pick} searchPath={picker.searchPath} initial={picker.initial} />
          </div>
        </>
      )}
    </section>
  );
}
