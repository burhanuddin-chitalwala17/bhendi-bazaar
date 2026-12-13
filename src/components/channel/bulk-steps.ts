import {
  BULK_FIX,
  BULK_RUN_ACTION,
  BULK_RUN_STATE,
  BULK_SEND_REFUSAL,
  type BulkFixGroupDTO,
  type BulkOverviewDTO,
  type BulkRunDTO,
  type BulkSendResultDTO,
} from "@server/channels/bulk-publish.types";
import { CARD_STATE, isListingSource, type ChannelsOverviewDTO, type ListingSource } from "@server/channels/channel-connection.types";
import { ROUTES } from "@server/shared/routes";
import { CHANNEL } from "@server/shared/channels";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";

import { BULK } from "./bulk-publish-copy";

/** The bulk page's three steps (ux.md); WhatsApp has only the first (R7). */
export const BULK_STEP = { FIX: "fix", PAGES: "pages", REVIEW: "review" } as const;
export type BulkStep = (typeof BULK_STEP)[keyof typeof BULK_STEP];

export const stepsFor = (source: ListingSource): BulkStep[] =>
  source === SOCIAL_PLATFORM.WHATSAPP ? [BULK_STEP.FIX] : [BULK_STEP.FIX, BULK_STEP.PAGES, BULK_STEP.REVIEW];

/** A run the page is still working on: its review, its suggestions or its send. */
export const isActive = (run: BulkRunDTO | null): run is BulkRunDTO =>
  !!run && run.state !== BULK_RUN_STATE.DONE && run.state !== BULK_RUN_STATE.SUPERSEDED;

/** ux.md "First use": step 1 if anything needs a fix, else the next step with work; a send in flight opens on Review. */
export function openingStep(overview: BulkOverviewDTO, run: BulkRunDTO | null): BulkStep {
  if (overview.source === SOCIAL_PLATFORM.WHATSAPP) return BULK_STEP.FIX;
  if (run?.state === BULK_RUN_STATE.SENDING) return BULK_STEP.REVIEW;
  if (overview.counts.needsFix > 0) return BULK_STEP.FIX;
  const creates = isActive(run) ? run.items.some((i) => i.action === BULK_RUN_ACTION.CREATE) : overview.counts.ready > 0;
  return creates && overview.source === CHANNEL.AMAZON ? BULK_STEP.PAGES : BULK_STEP.REVIEW;
}

/** ux.md "Empty": nothing ready, nothing to fix, and no run at work. */
export const isAllThere = (overview: BulkOverviewDTO, run: BulkRunDTO | null) =>
  overview.counts.ready === 0 && overview.counts.needsFix === 0 && !isActive(run);

export type FixAction = { kind: "link"; href: string } | { kind: "ours" };

/**
 * Where a group's Fix goes (R2, Q3): a missing fact to readiness-fix's page for it; a photo, description or refusal
 * to the product (its edit page when it is one, else the products list); the rest are the register's, not the shop's.
 */
export function fixAction(orgId: string, source: ListingSource, group: BulkFixGroupDTO): FixAction {
  switch (group.fix) {
    case BULK_FIX.MISSING_FACT:
      return group.fact ? { kind: "link", href: ROUTES.org.fixProductsFor(orgId, source, group.fact) } : { kind: "ours" };
    case BULK_FIX.NO_PHOTO:
    case BULK_FIX.AI_ONLY:
    case BULK_FIX.PHOTO_TOO_SMALL:
    case BULK_FIX.NO_DESCRIPTION:
    case BULK_FIX.REFUSED:
      return {
        kind: "link",
        href: group.productIds.length === 1 ? ROUTES.org.editProduct(orgId, group.productIds[0]) : ROUTES.org.products(orgId),
      };
    default:
      return { kind: "ours" };
  }
}

/** Ticked products in the run, what the Send button counts (journey 2). */
export const tickedCount = (run: BulkRunDTO) => run.items.filter((i) => i.ticked).length;

/** Amazon's page line (journey 1): suggested barcode matches, and new pages. */
export function pageCounts(run: BulkRunDTO) {
  const creates = run.items.filter((i) => i.action === BULK_RUN_ACTION.CREATE);
  return {
    offer: creates.filter((i) => i.page?.mode === "offer").length,
    fresh: creates.filter((i) => i.page?.mode === "new").length,
  };
}

export type SendAnswer =
  | { kind: "sent" }
  | { kind: "say"; text: string }
  | { kind: "review_again"; text: string }
  | { kind: "reread"; text: string }
  | { kind: "pages"; text: string }
  | { kind: "reconnect"; text: string };

/** What the screen does with Send's answer (ux.md Refused and Stale rows; bulk-publish u2 handoff). */
export function sendAnswer(result: BulkSendResultDTO, label: string): SendAnswer {
  switch (result.refused) {
    case null: return { kind: "sent" };
    case BULK_SEND_REFUSAL.NOTHING_TICKED: return { kind: "say", text: BULK.nothingTicked };
    case BULK_SEND_REFUSAL.NOTHING_NEW: return { kind: "say", text: BULK.nothingNew };
    case BULK_SEND_REFUSAL.STALE: return { kind: "review_again", text: BULK.stale(result.stale) };
    case BULK_SEND_REFUSAL.CHANGED: return { kind: "reread", text: BULK.changedElsewhere };
    case BULK_SEND_REFUSAL.PAGES_NOT_CHOSEN: return { kind: "pages", text: BULK.pagesFirst };
    case BULK_SEND_REFUSAL.NOT_CONNECTED: return { kind: "reconnect", text: BULK.notConnected(label) };
  }
}

/** The Products page's picker (Q8): exactly the channels whose card offers the bulk page, in card order. */
export function bulkEntryChannels(overview: Pick<ChannelsOverviewDTO, "cards" | "whatsapp">): { channel: ListingSource; label: string }[] {
  const listed = overview.cards.flatMap((card) =>
    isListingSource(card.channel) && card.state === CARD_STATE.CONNECTED ? [{ channel: card.channel, label: card.label }] : [],
  );
  const wa = overview.whatsapp;
  return wa?.state === CARD_STATE.CONNECTED ? [...listed, { channel: SOCIAL_PLATFORM.WHATSAPP, label: wa.label }] : listed;
}
