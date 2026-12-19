"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { SuggestionField } from "@server/catalog/suggestion-marks.types";
import { ASSIST_COPY } from "./assist-copy";
import { DESCRIPTION_CLAMP_CHARS } from "./assist-panel";
import { SuggestionOffer, WrittenMark } from "./SuggestionOffer";
import type { AssistFlow } from "./useAssistFlow";

/** The "Written for you" label beside a field's label, while the field still holds its suggestion (ux.md W3). */
export const assistAside = (assist: AssistFlow | undefined, field: SuggestionField): ReactNode =>
  assist?.marked.includes(field) ? <WrittenMark /> : undefined;

/** "Suggested: …" under a field the seller filled or touched: Use this / Keep mine (Q8, Q31). */
export function AssistOffer({ assist, field, onUse, display }: { assist: AssistFlow | undefined; field: SuggestionField; onUse?: () => void; display?: string }) {
  const offer = assist?.offers[field];
  if (!assist || !offer) return null;
  const text = display ?? (Array.isArray(offer.text) ? offer.text.join(" · ") : String(offer.text));
  return <SuggestionOffer text={text} onUse={() => (onUse ? onUse() : assist.use(field))} onKeep={() => assist.keep(field)} />;
}

/** A suggested description past six lines shows six, with "Show all" (ux.md W3 Long content). */
export function useDescriptionClamp(assist: AssistFlow | undefined, text: string) {
  const [all, setAll] = useState(false);
  const clamped = !!assist?.marked.includes("description") && text.length > DESCRIPTION_CLAMP_CHARS && !all;
  return {
    className: clamped ? "max-h-36 overflow-y-auto" : undefined,
    more: clamped ? (
      <Button type="button" variant="link" size="sm" className="h-auto min-h-10 p-0" onClick={() => setAll(true)}>
        {ASSIST_COPY.showAll}
      </Button>
    ) : null,
  };
}
