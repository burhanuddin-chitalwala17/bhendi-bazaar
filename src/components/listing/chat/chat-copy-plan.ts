import type { CopyPreviewDTO } from "@server/listing/chat/chat.types";
import type { ChatQuestion } from "@server/listing/listing-questions.types";
import { SAME_COPY } from "./chat-copy";
import { factsLine } from "./chat-lines";

/** The product options "Same as…" offers: the latest in this category first, then whatever the search finds (C6 First use). */
export interface CopyOption {
  id: string;
  name: string;
  categoryId: string;
}

export const COPY_VIEW = { LIST: "list", CONFIRM: "confirm" } as const;

/** Latest first in the product's own category, the rest after, never the product itself. */
export function offered(options: readonly CopyOption[], selfId: string | null, categoryId: string | null | undefined): { latest: CopyOption | null; rest: CopyOption[] } {
  const others = options.filter((o) => o.id !== selfId);
  const latest = categoryId ? (others.find((o) => o.categoryId === categoryId) ?? null) : null;
  return { latest, rest: others.filter((o) => o !== latest) };
}

/** What the confirmation says before anything is copied (C6 Partial, Success, Terminal error, Refused): sentences in order, none that does not apply. */
export function confirmLines(preview: CopyPreviewDTO, questions: readonly ChatQuestion[], category: string): { lines: string[]; canCopy: boolean } {
  const name = preview.from.name?.trim() || SAME_COPY.untitled;
  if (preview.copies.length === 0) return { lines: [SAME_COPY.noneFit(name, preview.from.category ?? category)], canCopy: false };
  const lines: string[] = [];
  if (!preview.sameCategory) lines.push(SAME_COPY.fits(name, preview.from.category ?? category, preview.copies.length));
  lines.push(SAME_COPY.confirm(preview.copies.length, name));
  if (preview.lacks.length > 0) lines.push(SAME_COPY.lacks(factsLine(preview.lacks, questions)));
  if (preview.replaces.length > 0) lines.push(SAME_COPY.replaces(preview.replaces.length, factsLine(preview.replaces, questions)));
  return { lines, canCopy: true };
}
