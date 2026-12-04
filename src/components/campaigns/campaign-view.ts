import type { StatusTone } from "@/components/shared/badges/StatusBadge";
import { blanksOf } from "@server/campaigns/templates";
import { CAMPAIGN_STATE, type CampaignProductDTO, type CampaignState } from "@server/campaigns/campaign.types";
import { TEMPLATE_BLANK } from "@server/campaigns/campaigns.types";

const TONES: Record<CampaignState, StatusTone> = {
  DRAFT: "neutral",
  SCHEDULED: "info",
  SENDING: "info",
  STOPPED: "warning",
  DONE: "success",
  LATE: "warning",
  CANCELLED: "neutral",
};
export const stateTone = (state: CampaignState): StatusTone => TONES[state];

/** Blanks the run fills per customer or from the shop; the shop writes only the rest (Q5). */
const FILLED_AT_SEND: readonly string[] = [TEMPLATE_BLANK.CUSTOMER_NAME, TEMPLATE_BLANK.SHOP_NAME];
export const ownBlanks = (body: string): string[] => blanksOf(body).filter((b) => !FILLED_AT_SEND.includes(b)).map((b) => b.toLowerCase());

/** The message as a customer reads it, the shop's words in its blanks; an unfilled one keeps its name. */
export const previewOf = (body: string, values: Record<string, string>, shopName: string, sample: string): string =>
  body.replace(/\{\{\s*([A-Za-z_]+)\s*\}\}/g, (_, raw: string) => {
    const blank = raw.toUpperCase();
    return blank === TEMPLATE_BLANK.CUSTOMER_NAME ? sample : blank === TEMPLATE_BLANK.SHOP_NAME ? shopName : values[blank.toLowerCase()]?.trim() || `[${blank.toLowerCase()}]`;
  });

/** A minute the shop picked, read as IST whatever the browser's zone (Q13), and back. */
export const fromLocalInput = (value: string): Date | null => (value ? new Date(`${value}:00+05:30`) : null);
export const toLocalInput = (iso: string | null): string =>
  iso ? new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 16) : "";

export const isSending = (state: CampaignState) => state === CAMPAIGN_STATE.SENDING;

/**
 * The Products rows (Q24): picked ones are never hidden by a search, so they come first; `results` null is no search.
 * A picked product `known` cannot name was deleted from the shop: the editor offers to remove it instead.
 */
export function productRows(
  value: readonly string[],
  known: ReadonlyMap<string, CampaignProductDTO>,
  offered: readonly CampaignProductDTO[],
  results: readonly CampaignProductDTO[] | null,
): CampaignProductDTO[] {
  const named = (ids: readonly string[]) => ids.flatMap((id) => known.get(id) ?? []);
  if (!results) {
    const offeredIds = new Set(offered.map((p) => p.id));
    return [...named(value.filter((id) => !offeredIds.has(id))), ...offered];
  }
  const picked = new Set(value);
  return [...named(value), ...results.filter((p) => !picked.has(p.id))];
}
