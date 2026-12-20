import type { ChatMessageDTO } from "@server/listing/chat/chat.types";

/** Earlier messages go before what is held; one already held is not shown twice (a page can overlap a poll). */
export function mergeBefore(held: readonly ChatMessageDTO[], earlier: readonly ChatMessageDTO[]): ChatMessageDTO[] {
  const seen = new Set(held.map((m) => m.id));
  return [...earlier.filter((m) => !seen.has(m.id)), ...held];
}

export function mergeAfter(held: readonly ChatMessageDTO[], fresh: readonly ChatMessageDTO[]): ChatMessageDTO[] {
  const seen = new Set(held.map((m) => m.id));
  return [...held, ...fresh.filter((m) => !seen.has(m.id))];
}
