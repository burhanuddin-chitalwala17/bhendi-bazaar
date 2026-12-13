import { BULK_FIX, type BulkFix } from "@server/channels/bulk-publish.types";

import { NO_NEW_HERE } from "./platform-listing-copy";

/** Every string the bulk page shows, as signed off in a01d0ae1:docs/specs/bulk-publish/ux.md (Copy deck). This file is now the source (ADR-0073). */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export { LISTING_SOURCE_LABELS as SOURCE_LABEL } from "@server/channels/channel-connection.types";

export const BULK = {
  entry: "Publish many",
  whatsappEntry: "Fix what's left out",
  productsEntry: "Put on a channel",
  title: (label: string) => `Put your products on ${label}`,
  whatsappTitle: "Fix what's left out of WhatsApp",
  bar: (c: { there: number; ready: number; needsFix: number; leftOut: number }) =>
    `${c.there} there · ${c.ready} ready · ${c.needsFix} need a fix · ${c.leftOut} left out`,
  checking: "Checking your products…",
  empty: (label: string) => `All your products are on ${label}.`,
  emptyWhatsapp: "Nothing is left out of WhatsApp.",
  emptyDescription: "New products you add are counted here.",
  steps: { fix: "Fix", pages: "Pages", review: "Review" },
  stepsLabel: "Steps",
  noFixes: "Nothing needs a fix.",
  fixButton: (n: number) => `Fix ${n}`,
  /** Not the shop's to fix: the register or the channel's own definition (bulk-publish u1 handoff). */
  ours: "We're fixing this. Nothing for you to do.",
  refusedWhy: "WhatsApp turned these down. Open each product to see why.",
  movedToReady: (n: number) => `${n} moved to ready.`,
  pagesLine: (offer: number, fresh: number, label: string) => `${offer} match a page on ${label} by barcode · ${fresh} need a new page`,
  suggesting: (done: number, of: number) => `Looking for pages · ${done} of ${of}`,
  acceptAll: "Accept all suggestions",
  sellHere: "Sell on this page",
  newPage: "Create a new page",
  family: "Goes with its family",
  chosen: "Chosen",
  noNewHere: NO_NEW_HERE,
  groups: { create: "New listings", update: "Changes", leftOut: "Left out" },
  leftOutLine: (needsFix: number, leftOut: number) =>
    `${plural(needsFix, "needs", "need")} a fix${leftOut > 0 ? ` · ${leftOut} taken off sale` : ""}`,
  tickGroup: (group: string) => `Tick all in ${group}`,
  tick: (name: string) => `Send ${name}`,
  showMore: "Show 50 more",
  seeChanges: "See old and new",
  changes: (fields: string[]) => fields.join(", "),
  send: (n: number) => `Send ${n}`,
  starting: "Starting…",
  sending: (done: number, of: number) => `Sending · ${done} of ${of}`,
  canLeave: "You can leave this page. Sending carries on.",
  sent: (n: number) => `${n} sent. Each shows its result on its listing.`,
  viewListings: "View listings",
  runAgain: "Review again",
  nothingTicked: "Tick at least one product.",
  nothingNew: "Nothing new to send",
  stale: (n: number) => `${n} changed since you reviewed. Review again.`,
  changedElsewhere: "This review changed in another tab. It has been read again.",
  pagesFirst: "Choose a page for every new listing first.",
  notConnected: (label: string) => `${label} needs reconnecting before anything can be sent.`,
  reconnect: "Reconnect",
  failed: "That didn't work. Try again.",
  reasons: {
    already_there: "Already there",
    changed: "Changed since review, not sent",
    sending: "Still being sent",
    gone: "No longer there",
  },
} as const;

/** A fix group's name (ux.md journey 1); a fact or field group is named by its own label. */
export function fixGroupName(fix: BulkFix, label: string | null): string {
  switch (fix) {
    case BULK_FIX.NO_PHOTO: return "No photo";
    case BULK_FIX.AI_ONLY: return "Only AI-made photos";
    case BULK_FIX.PHOTO_TOO_SMALL: return "Photo too small";
    case BULK_FIX.NO_DESCRIPTION: return "No description";
    case BULK_FIX.MISSING_FACT: return `Missing ${(label ?? "a detail").toLowerCase()}`;
    case BULK_FIX.UNMAPPED_VALUE: return `${label ?? "An answer"} not known to the channel yet`;
    case BULK_FIX.NO_CATEGORY: return "No category on the channel yet";
    case BULK_FIX.MISSING_FIELD: return `Missing ${(label ?? "a field").toLowerCase()}`;
    case BULK_FIX.REFUSED: return "Turned down";
  }
}
