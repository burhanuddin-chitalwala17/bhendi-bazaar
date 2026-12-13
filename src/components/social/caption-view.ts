import type { CaptionPriceChangeDto } from "@server/content/caption.types";
import { formatCurrency } from "@/lib/format";

export type CaptionPlacement = "replace" | "below";

/** Where a drafted caption goes (ux journey 4): an empty box is filled; words the shop wrote are replaced only when asked. */
export function placeCaption(current: string, draft: string, placement?: CaptionPlacement): { ask: boolean; caption: string } {
  if (current.trim() === "" || placement === "replace") return { ask: false, caption: draft };
  if (placement === "below") return { ask: false, caption: `${current.trimEnd()}\n\n${draft}` };
  return { ask: true, caption: current };
}

/** The price-changed note (ux journey 5) from the first change; a swap is offered only when every change allows it (Q52). */
export function priceNote(changes: readonly CaptionPriceChangeDto[]): { was: string; now: string; rewritable: boolean } | null {
  const [first] = changes;
  if (!first) return null;
  return { was: formatCurrency(first.wasPaise), now: formatCurrency(first.nowPaise), rewritable: changes.every((c) => c.rewritable) };
}
