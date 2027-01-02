import { FEATURE, type Feature } from "./feature-access.types";

/**
 * Every org route method and every paid job, classified (subscriptions/feature-access D9). A route
 * that needs a feature passes it to `withOrg`; `core` costs a reason sentence. A job names the
 * feature its shop must hold, or `core` with why. `tests/unit/feature-registry.test.ts` reads the
 * route tree and the job registry and fails anything unclassified, any entry with nothing behind
 * it, and a paid route whose `withOrg` does not carry its feature.
 */

type Classification = { readonly feature: Feature } | { readonly core: string };

const CH = { feature: FEATURE.CHANNELS } as const;
const AI = { feature: FEATURE.AI_LISTING } as const;
const ENH = { feature: FEATURE.IMAGE_ENHANCEMENT } as const;

const FREE = "Part of running a shop on Bhendi Bazaar, which stays free (feature-access Q2).";
const STOREFRONT_BUILD = "Building the storefront stays free so it is ready when switched on (Q18); only showing it is locked.";
const SCREEN_READ = "A read that draws a channel screen; screens open and show what is there, only actions lock (Q20).";
const SERVICE = "Mixes free and paid actions; the paid one refuses in its service (D5, D7).";

export const ORG_ROUTE_FEATURES: Record<string, Classification> = {
  "DELETE /api/org/[orgId]/bidding/[id]": { core: FREE },
  "GET /api/org/[orgId]/bidding/products": { core: FREE },
  "GET /api/org/[orgId]/bidding": { core: FREE },
  "POST /api/org/[orgId]/bidding": { core: FREE },
  "POST /api/org/[orgId]/brands/[brandId]/retire": { core: FREE },
  "PATCH /api/org/[orgId]/brands/[brandId]": { core: FREE },
  "POST /api/org/[orgId]/brands": { core: FREE },

  "GET /api/org/[orgId]/channels/[channel]/connect": CH,
  "POST /api/org/[orgId]/channels/[channel]/connection/check": CH,
  "DELETE /api/org/[orgId]/channels/[channel]/connection": {
    core: "Disconnecting is always allowed: a lock never traps a shop's marketplace credential.",
  },
  "POST /api/org/[orgId]/channels/[channel]/families/[familyId]": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/bring-back": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/facts": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/leave-off": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/link-back": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/photos/retry": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/request": {
    core: "Refused by platformListingService.complaint (D5); this route already reaches channels and requests.",
  },
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/unlink": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/dismiss-group": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/read": CH,
  "GET /api/org/[orgId]/channels/[channel]/listings/read": { core: SCREEN_READ },
  "PUT /api/org/[orgId]/channels/[channel]/locations": CH,
  "POST /api/org/[orgId]/channels/[channel]/publish": CH,
  "PUT /api/org/[orgId]/channels/[channel]/stock-sync": {
    core: "Pausing sync must always work; turning it on refuses in channelStockService.turnOn (D5).",
  },
  "POST /api/org/[orgId]/channels/family": CH,
  "PUT /api/org/[orgId]/channels": {
    core: "Turns Google or Meta on or off. Off is always allowed; on refuses in the handler from the scope (Q4, D7).",
  },
  "GET /api/org/[orgId]/channels/settle/products": { core: SCREEN_READ },
  "POST /api/org/[orgId]/channels/settle": CH,

  "POST /api/org/[orgId]/enhancements/[id]/accept": { core: "A proposal already made is the shop's (Q32)." },
  "POST /api/org/[orgId]/enhancements/[id]/discard": { core: "A proposal already made is the shop's (Q32)." },
  "GET /api/org/[orgId]/enhancements/[id]": { core: "Reading a proposal already made (Q12)." },
  "POST /api/org/[orgId]/enhancements": ENH,
  "GET /api/org/[orgId]/enhancements/usage": ENH,
  "POST /api/org/[orgId]/enhancements/styled": ENH,
  "POST /api/org/[orgId]/products/[id]/auto-scenes": ENH,
  "GET /api/org/[orgId]/enhancements/styled/quote": ENH,

  "POST /api/org/[orgId]/families": { core: FREE },
  "PUT /api/org/[orgId]/listing-defaults": { core: FREE },
  "GET /api/org/[orgId]/listing-values": { core: FREE },
  "PATCH /api/org/[orgId]/locations/[locationId]": { core: FREE },
  "DELETE /api/org/[orgId]/locations/[locationId]": { core: FREE },
  "GET /api/org/[orgId]/locations": { core: FREE },
  "POST /api/org/[orgId]/locations": { core: FREE },
  "POST /api/org/[orgId]/media/[assetId]/crop": { core: FREE },
  "PUT /api/org/[orgId]/media/[assetId]/poster": { core: FREE },
  "PUT /api/org/[orgId]/media/[assetId]/tags": { core: FREE },
  "GET /api/org/[orgId]/credits": { core: FREE },
  "POST /api/org/[orgId]/media/[assetId]/retire": { core: FREE },
  "GET /api/org/[orgId]/media/[assetId]/download": { core: FREE },
  "HEAD /api/org/[orgId]/media/[assetId]/download": { core: FREE },
  "GET /api/org/[orgId]/media/[assetId]": { core: FREE },
  "GET /api/org/[orgId]/media": { core: FREE },
  "POST /api/org/[orgId]/media/retire": { core: FREE },
  "POST /api/org/[orgId]/media/tags": { core: FREE },
  "POST /api/org/[orgId]/media/download-links": { core: FREE },
  "POST /api/org/[orgId]/media/video-status": { core: FREE },
  "PATCH /api/org/[orgId]/products/[id]/archive": { core: FREE },
  "GET /api/org/[orgId]/products/[id]/listings/[channel]/pages": CH,
  "PUT /api/org/[orgId]/products/[id]/listings/[channel]": {
    core: "Saves a listing's own answers, which stay editable so it is ready when switched on (Q5, Q34); sending refuses.",
  },
  "POST /api/org/[orgId]/products/[id]/listings/[channel]": { core: SERVICE },
  "PATCH /api/org/[orgId]/products/[id]": { core: FREE },
  "DELETE /api/org/[orgId]/products/[id]": { core: FREE },
  // ai-listing-assist D14: no model is called, so it answers when suggestions are off.
  "GET /api/org/[orgId]/products/[id]/questions": { core: FREE },
  // ai-listing-assist D16: both reach the writing port's spend, so a shop with the switch off is refused before the handler.
  "POST /api/org/[orgId]/products/[id]/suggest": AI,
  "GET /api/org/[orgId]/assist/usage": AI,
  // listing-chat D12: the conversation's reads and the switch call no model, so they answer with the feature off (R13).
  "GET /api/org/[orgId]/products/[id]/chat": { core: FREE },
  "POST /api/org/[orgId]/products/[id]/chat/switch": { core: FREE },
  // listing-chat D12, R13: saving a set, undoing it and previewing a copy call no model, so the cards save with the feature off. sale-preview D6: a set may also name a marketplace to send to; `add` -> `keep` drops a locked one.
  "POST /api/org/[orgId]/products/[id]/chat/sets": { core: FREE },
  "POST /api/org/[orgId]/products/[id]/chat/undo": { core: FREE },
  "GET /api/org/[orgId]/products/[id]/chat/copy-preview": { core: FREE },
  // sale-preview D1: "Where it will sell" reads readiness, the plan and the feeds and calls no marketplace, so a shop without Channels still sees its places locked (Q3).
  "GET /api/org/[orgId]/products/[id]/sell-places": { core: FREE },
  "POST /api/org/[orgId]/products/[id]/sell-places/preview": { core: FREE },
  // sale-preview D4: adding a marketplace to a product on sale is the paid act; the keep also drops a locked one.
  "POST /api/org/[orgId]/products/[id]/sell-places": CH,
  // sale-preview D6: the refusal read asks the plan as the listing screen does.
  "GET /api/org/[orgId]/products/[id]/sell-places/refusal": CH,
  // listing-chat D4, D12: the one chat route that calls a model, so a shop with the feature off is refused before the handler (R13).
  "POST /api/org/[orgId]/products/[id]/chat/read": AI,
  // voice-input D5: only the create reserves money; the rest finish what it paid for, so a feature switched off between the two still lets the note through.
  "POST /api/org/[orgId]/products/[id]/voice-notes": AI,
  "GET /api/org/[orgId]/products/[id]/voice-notes": { core: "Finishing a note already paid for." },
  "GET /api/org/[orgId]/products/[id]/voice-notes/[noteId]": { core: "Finishing a note already paid for." },
  "POST /api/org/[orgId]/products/[id]/voice-notes/[noteId]/uploaded": { core: "Finishing a note already paid for." },
  "POST /api/org/[orgId]/products/[id]/voice-notes/[noteId]/delivered": { core: "Finishing a note already paid for." },
  // video-input D3, D8: only the create reserves money and counts the product; the rest finish what it paid for, so a feature switched off after it still lets the video through.
  "POST /api/org/[orgId]/products/[id]/video-reads": AI,
  "GET /api/org/[orgId]/products/[id]/video-reads": { core: "Finishing a video already paid for." },
  "GET /api/org/[orgId]/products/[id]/video-reads/[readId]": { core: "Finishing a video already paid for." },
  "DELETE /api/org/[orgId]/products/[id]/video-reads/[readId]": { core: "Finishing a video already paid for." },
  "POST /api/org/[orgId]/products/[id]/video-reads/[readId]/parts": { core: "Finishing a video already paid for." },
  "POST /api/org/[orgId]/products/[id]/video-reads/[readId]/uploaded": { core: "Finishing a video already paid for." },
  "POST /api/org/[orgId]/products/[id]/video-reads/[readId]/use": { core: "Finishing a video already paid for." },
  "POST /api/org/[orgId]/products/[id]/video-reads/[readId]/retry": AI,
  "POST /api/org/[orgId]/products/bulk-edit": { core: SERVICE },
  "POST /api/org/[orgId]/products/bulk/marker": { core: FREE },
  "POST /api/org/[orgId]/products/bulk": { core: FREE },
  "GET /api/org/[orgId]/products/bulk/sample": { core: FREE },
  "POST /api/org/[orgId]/products/bulk/validate": { core: FREE },
  "PUT /api/org/[orgId]/products/facts": { core: FREE },
  "POST /api/org/[orgId]/products/readiness": {
    core: "Readiness advises on every channel whatever the plan (Q5, ADR-0053).",
  },
  "GET /api/org/[orgId]/products": { core: FREE },
  // listing-drafts Q22: drafts are how every product is made, so none of these is the AI listing feature.
  "POST /api/org/[orgId]/products/drafts": { core: FREE },
  "PATCH /api/org/[orgId]/products/[id]/draft": { core: FREE },
  "DELETE /api/org/[orgId]/products/[id]/draft": { core: FREE },
  "POST /api/org/[orgId]/products/[id]/put-on-sale": { core: FREE },
  // bulk-photo-drop D12: making drafts from photos, and reading the queue, stay free; the routes that call a model arrive with U2 and U4.
  "POST /api/org/[orgId]/listing-batches": { core: FREE },
  "GET /api/org/[orgId]/listing-batches/current": { core: FREE },
  "POST /api/org/[orgId]/listing-batches/[id]/photos": { core: FREE },
  "PATCH /api/org/[orgId]/listing-batches/[id]/photos/[clientKey]": { core: FREE },
  "POST /api/org/[orgId]/listing-batches/[id]/close": { core: FREE },
  // U2: sorting calls a model, so it is AI listing; sorting by hand and editing the groups stay free (D12).
  "POST /api/org/[orgId]/listing-batches/[id]/sort": AI,
  "POST /api/org/[orgId]/listing-batches/[id]/sort-myself": { core: "Sorting by hand is free and must work with AI listing off (bulk-photo-drop D12, Q20)." },
  "PUT /api/org/[orgId]/listing-batches/[id]/groups": { core: FREE },
  "POST /api/org/[orgId]/listing-batches/[id]/make": { core: "Making drafts from a shop's photos is free: a shop without AI listing still gets its drafts (bulk-photo-drop D12, R12)." },
  "POST /api/org/[orgId]/listing-batches/[id]/groups/[groupId]/suggest": AI,
  // U4: only reading a typed "Other" calls a model; chips, prices and Put on sale stay free (D12).
  "POST /api/org/[orgId]/listing-batches/[id]/answers": { core: "A chip answer needs no model, so a shop without AI listing answers across products too (bulk-photo-drop D12)." },
  "POST /api/org/[orgId]/listing-batches/[id]/answers/read": AI,
  "POST /api/org/[orgId]/listing-batches/[id]/answers/[answerId]/undo": { core: FREE },
  "POST /api/org/[orgId]/listing-batches/[id]/values": { core: FREE },
  "POST /api/org/[orgId]/listing-batches/[id]/put-on-sale": { core: FREE },
  // sale-preview D5: B7's counts read readiness and the plan and call no marketplace; a shop without Channels sees them locked (Q3). Starting a listing stays behind keep, which drops a locked one.
  "GET /api/org/[orgId]/listing-batches/[id]/put-on-sale/preview": { core: FREE },
  "PATCH /api/org/[orgId]/promotions/[id]": { core: FREE },
  "DELETE /api/org/[orgId]/promotions/[id]": { core: FREE },
  "GET /api/org/[orgId]/promotions/products": { core: FREE },
  "GET /api/org/[orgId]/promotions": { core: FREE },
  "POST /api/org/[orgId]/promotions": { core: FREE },
  "POST /api/org/[orgId]/requests": { core: "An issue in the shop's own words stays free (Q19)." },
  "POST /api/org/[orgId]/setup/hidden": { core: FREE },
  "DELETE /api/org/[orgId]/setup/hidden": { core: FREE },
  "POST /api/org/[orgId]/setup/shared": { core: FREE },
  "POST /api/org/[orgId]/shipments/[id]/cancel": { core: FREE },
  "GET /api/org/[orgId]/shipments/[id]/label": { core: FREE },
  "POST /api/org/[orgId]/shipments/[id]/ready": { core: FREE },
  "PATCH /api/org/[orgId]/shop/contact": { core: FREE },
  "PATCH /api/org/[orgId]/shop/details": { core: FREE },
  "PATCH /api/org/[orgId]/storefront/banners/[bannerId]": { core: STOREFRONT_BUILD },
  "DELETE /api/org/[orgId]/storefront/banners/[bannerId]": { core: STOREFRONT_BUILD },
  "PATCH /api/org/[orgId]/storefront/banners/reorder": { core: STOREFRONT_BUILD },
  "GET /api/org/[orgId]/storefront/banners": { core: STOREFRONT_BUILD },
  "POST /api/org/[orgId]/storefront/banners": { core: STOREFRONT_BUILD },
  "PATCH /api/org/[orgId]/storefront/handle": { core: STOREFRONT_BUILD },
  "POST /api/org/[orgId]/storefront/look/revert": { core: STOREFRONT_BUILD },
  "PUT /api/org/[orgId]/storefront/look": { core: STOREFRONT_BUILD },
  "GET /api/org/[orgId]/storefront": { core: STOREFRONT_BUILD },
  "PATCH /api/org/[orgId]/storefront": { core: STOREFRONT_BUILD },
  "POST /api/org/[orgId]/upload/confirm": { core: FREE },
  "POST /api/org/[orgId]/upload": { core: FREE },
  "POST /api/org/[orgId]/upload/token": { core: FREE },
};

const SKIPS = "Ends succeeded with a skip for a shop without Channels (D8).";
const PASS = "A pass over many shops that reads the holders once and leaves the rest out (D8).";

/** Every job type the domains register, and what its shop must hold. */
export const JOB_FEATURES: Record<string, { readonly feature: Feature; readonly how: string } | { readonly core: string }> = {
  "channels.read-listings": { ...CH, how: SKIPS },
  "channels.copy-listing-photos": { ...CH, how: SKIPS },
  "channels.fill-facts": { ...CH, how: SKIPS },
  "channels.publish-listing": { ...CH, how: SKIPS },
  "channels.start-listings": { ...CH, how: SKIPS },
  "channels.push-stock": { ...CH, how: "channelStockService.push sends nothing for a shop without Channels (D8, Q9)." },
  "channels.stock-changed": { ...CH, how: "Only queues pushes; each push checks its shop (D8)." },
  "channels.check-stock": { ...CH, how: PASS },
  "channels.check-orders": { ...CH, how: PASS },
  "channels.check-listings": { ...CH, how: "A locked shop's due look is recorded missed, never asked (D8)." },
  "channels.check-listing-problems": { ...CH, how: PASS },
  "channels.maintain": { ...CH, how: "Renews and re-seals every shop's tokens (Q11); health-checks only holders (D5)." },
  "image.enhance": { core: "Work already queued finishes after a lock (Q12); new work is refused at request." },
  "requests.listing-complaints": { core: "Raised only for holders: channels refuses the listing work that would complain (D5)." },
  "requests.daily": { core: "Its marketplace needs come from channelTypesService.connectedOrgs, which keeps holders only (D5)." },
  "requests.ticket-resolved": { core: "Tells the shop a ticket it already had is resolved." },
  "listing.bulk-sort": { ...AI, how: "A job queued before the feature went off ends as Sort them myself: one group, FEATURE_OFF (bulk-photo-drop D12)." },
  "listing.bulk-make": { core: "Making drafts from a shop's photos is free (bulk-photo-drop D12)." },
  "listing.bulk-suggest": { ...AI, how: "A job queued before the feature went off ends its row No suggestion, AI listing is off: the draft stays (bulk-photo-drop D12)." },
  "content.voice-transcribe": { ...AI, how: "Work already queued finishes; the note was paid for at create (voice-input D4)." },
  "content.video-read": { ...AI, how: "Work already queued finishes; the video was paid for at create (video-input D4)." },
  "content.private-media-purge": { core: "Clears recordings and words past their time, for every shop (voice-input D6)." },
  "listing.refresh-completeness": { core: "Readiness advises on every channel whatever the plan (Q5)." },
  "media.sweep": { core: FREE },
  "media.transcode": { core: FREE },
  "notify.send": { core: FREE },
  "org.email-changed": { core: FREE },
  "payment.reconcile": { core: FREE },
  "fulfilment.sweep": { core: FREE },
  "ping": { core: "The worker's own health check." },
};
