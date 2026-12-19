"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ASSIST_COPY } from "./assist-copy";
import { OFFER_CLAMP_CHARS } from "./assist-panel";

/** The small label beside a field's own label while the field holds a suggestion (ux.md W3). */
export function WrittenMark() {
  return (
    <Badge variant="secondary" className="text-2xs">
      {ASSIST_COPY.written}
    </Badge>
  );
}

/**
 * "Suggested: {text}" under a field the seller already filled or touched (ux.md W3 Refused, Q8, Q31): the suggestion is
 * never put over their own words. Two lines, with "Show all" past that.
 */
export function SuggestionOffer({ text, onUse, onKeep }: { text: string; onUse: () => void; onKeep: () => void }) {
  const [open, setOpen] = useState(false);
  const long = text.length > OFFER_CLAMP_CHARS;
  return (
    <div className="space-y-2 rounded-field border border-border bg-muted/40 p-3" data-testid="suggestion-offer">
      <p className={cn("text-small text-foreground", long && !open && "line-clamp-2")}>{ASSIST_COPY.suggested(text)}</p>
      {long && !open && (
        <Button type="button" variant="link" size="sm" className="h-auto min-h-10 p-0" onClick={() => setOpen(true)}>
          {ASSIST_COPY.showAll}
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onUse}>
          {ASSIST_COPY.useThis}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onKeep}>
          {ASSIST_COPY.keepMine}
        </Button>
      </div>
    </div>
  );
}
