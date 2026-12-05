import { CATALOGUE_LINE, SHOWN_LEFT_OUT, type ShownLeftOut, type WhatsAppCatalogueDTO } from "./catalogue-view.types";

/** The WhatsApp card's catalogue line from what the catalogue's tables hold (ux.md state matrix, D7); pure. */

/** ux.md "Stale": changes waiting longer than this since the last update. */
export const STALE_AFTER_MS = 60 * 60_000;

export interface CatalogueFacts {
  /** The number is connected; otherwise updates have stopped (Q10). */
  connected: boolean;
  sent: number;
  pending: number;
  refused: number;
  /** Left-out items by reason code, "not live" included: it is dropped here. */
  leftOutBy: Readonly<Record<string, number>>;
  lastFinishedAt: Date | null;
  /** The latest batch ended with its items still waiting: Meta failed it or refused the call. */
  lastFailed: boolean;
}

const shown = (reason: string): reason is ShownLeftOut => (SHOWN_LEFT_OUT as readonly string[]).includes(reason);

export function catalogueLine(facts: CatalogueFacts, now: Date): WhatsAppCatalogueDTO {
  const leftOutBy: Partial<Record<ShownLeftOut, number>> = {};
  let leftOut = 0;
  for (const [reason, count] of Object.entries(facts.leftOutBy)) {
    if (!shown(reason) || count === 0) continue;
    leftOutBy[reason] = count;
    leftOut += count;
  }
  const { sent, pending, refused, lastFinishedAt } = facts;
  const line = !facts.connected
    ? CATALOGUE_LINE.STOPPED
    : lastFinishedAt === null && sent + pending > 0
      ? CATALOGUE_LINE.FIRST_USE
      : sent + pending + refused + leftOut === 0
        ? CATALOGUE_LINE.EMPTY
        : facts.lastFailed
          ? CATALOGUE_LINE.RETRYABLE
          : pending > 0 && (lastFinishedAt === null || now.getTime() - lastFinishedAt.getTime() > STALE_AFTER_MS)
            ? CATALOGUE_LINE.STALE
            : CATALOGUE_LINE.SUCCESS;
  return {
    line,
    inCatalogue: sent,
    waiting: pending,
    total: sent + pending + refused,
    leftOut,
    leftOutBy,
    refused,
    updatedAt: lastFinishedAt?.toISOString() ?? null,
  };
}
