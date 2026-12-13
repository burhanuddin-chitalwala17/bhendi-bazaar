"use client";

import { Button } from "@/components/ui/button";
import { isKeyword, matchesKeyword } from "@server/automations/comment-rules";
import { COMMENT_RULES_COPY as COPY } from "./comment-rules-copy";

/**
 * The caption helper (comment-automations ux journey 1, decisions Q25): while the post's rule is on and the caption
 * doesn't name its keyword, it offers to add "Comment SHOP for the link". Matched as a comment is, so "shop 👇" counts.
 */
export function CaptionKeywordHint({ caption, keyword, on, onAdd }: { caption: string; keyword: string; on: boolean; onAdd: (caption: string) => void }) {
  if (!on || !isKeyword(keyword) || matchesKeyword(caption, keyword)) return null;
  const line = COPY.captionLine(keyword);
  const body = caption.trimEnd();
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => onAdd(body ? `${body}\n\n${line}` : line)}>
      {COPY.addToCaption(keyword)}
    </Button>
  );
}
