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
const ENH = { feature: FEATURE.IMAGE_ENHANCEMENT } as const;

const FREE = "Part of running a shop on Bhendi Bazaar, which stays free (feature-access Q2).";
const STOREFRONT_BUILD = "Building the storefront stays free so it is ready when switched on (Q18); only showing it is locked.";
const SCREEN_READ = "A read that draws a channel screen; screens open and show what is there, only actions lock (Q20).";
const SOURCE = "Acts on a marketplace's listings (Channels) or a WhatsApp catalogue's (Social selling); the service asserts the source's plan (whatsapp-catalogue-import Q7).";
const SERVICE = "Mixes free and paid actions; the paid one refuses in its service (D5, D7).";

export const ORG_ROUTE_FEATURES: Record<string, Classification> = {
  "DELETE /api/org/[orgId]/bidding/[id]": { core: FREE },
  "GET /api/org/[orgId]/bidding/products": { core: FREE },
  "GET /api/org/[orgId]/bidding": { core: FREE },
  "POST /api/org/[orgId]/bidding": { core: FREE },
  "POST /api/org/[orgId]/brands/[brandId]/retire": { core: FREE },
  "PATCH /api/org/[orgId]/brands/[brandId]": { core: FREE },
  "POST /api/org/[orgId]/brands": { core: FREE },

  "POST /api/org/[orgId]/audience/contacts/[id]/number": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/audience/lists": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/audience/lists/count": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/audience/lists/[id]/members": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/audience/imports": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/audience/imports/preview": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/inbox/conversations/[id]/support-share": { feature: FEATURE.SOCIAL_SELLING },
  "DELETE /api/org/[orgId]/inbox/conversations/[id]/support-share": { core: "Stopping a share is the shop's privacy, whatever the plan (inbox-core R14)." },
  "GET /api/org/[orgId]/inbox/privacy": { core: "Who has opened a shop's chats is its to see whatever the plan (inbox-core R14)." },
  "POST /api/org/[orgId]/posts": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/posts/[id]": { feature: FEATURE.SOCIAL_SELLING },
  "PUT /api/org/[orgId]/posts/[id]": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/posts/[id]/duplicate": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/posts/[id]/caption": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/channels/instagram/places": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/posts/[id]/picture": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/posts/[id]/caption/price": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/posts/[id]/caption/price": { feature: FEATURE.SOCIAL_SELLING },

  "POST /api/org/[orgId]/inbox/conversations/[id]/messages": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/inbox/conversations/[id]/actions": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/inbox/conversations/[id]/actions": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/inbox/messages/[id]/undo": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/inbox/messages/[id]/retry": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/posts/[id]/schedule": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/posts/[id]/cancel": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/posts/release": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/posts/[id]/status/posted": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/posts/[id]/status/skipped": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/posts/[id]/comment-activity": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/comment-rules/[id]/pause": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/comment-rules/[id]/resume": { feature: FEATURE.SOCIAL_SELLING },
  "PUT /api/org/[orgId]/posts/[id]/comment-rule": { feature: FEATURE.SOCIAL_SELLING },
  "PUT /api/org/[orgId]/comment-rules/shop-wide": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/inbox/auto-replies": { feature: FEATURE.SOCIAL_SELLING },
  "PATCH /api/org/[orgId]/inbox/auto-replies": { feature: FEATURE.SOCIAL_SELLING },
  "PATCH /api/org/[orgId]/inbox/auto-replies/timing": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/inbox/auto-replies/try": { feature: FEATURE.SOCIAL_SELLING },

  "GET /api/org/[orgId]/inbox/conversations": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/inbox/conversations/[id]": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/inbox/conversations/[id]/read": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/inbox/counts": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/inbox/changes": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/inbox/messages/[id]/media": { feature: FEATURE.SOCIAL_SELLING },

  "GET /api/org/[orgId]/channels/[channel]/connect": CH,
  "GET /api/org/[orgId]/channels/instagram/connect": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/channels/whatsapp/connect": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/channels/[channel]/connection/check": CH,
  "POST /api/org/[orgId]/channels/instagram/connection/check": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/channels/whatsapp/connection/check": { feature: FEATURE.SOCIAL_SELLING },
  "POST /api/org/[orgId]/channels/whatsapp/settle/done": { feature: FEATURE.SOCIAL_SELLING },
  "GET /api/org/[orgId]/channels/whatsapp/connection": { core: SCREEN_READ },
  "DELETE /api/org/[orgId]/channels/whatsapp/connection": {
    core: "Disconnecting is always allowed: a lock never traps a shop's WhatsApp credential (connect-whatsapp D7).",
  },
  "POST /api/org/[orgId]/channels/instagram/replies": {
    core: "Records that the shop allowed message access; it calls nothing at Instagram, so a lock has nothing to stop (connect-instagram Q19).",
  },
  "DELETE /api/org/[orgId]/channels/instagram/connection": {
    core: "Disconnecting is always allowed: a lock never traps a shop's Instagram credential (connect-instagram D5).",
  },
  "DELETE /api/org/[orgId]/channels/[channel]/connection": {
    core: "Disconnecting is always allowed: a lock never traps a shop's marketplace credential.",
  },
  "POST /api/org/[orgId]/channels/[channel]/families/[familyId]": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/bring-back": { core: SOURCE },
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/facts": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/leave-off": { core: SOURCE },
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/link-back": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/photos/retry": { core: SOURCE },
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/request": {
    core: "Refused by platformListingService.complaint (D5); this route already reaches channels and requests.",
  },
  "POST /api/org/[orgId]/channels/[channel]/listings/[id]/unlink": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/dismiss-group": CH,
  "POST /api/org/[orgId]/channels/[channel]/listings/read": { core: SOURCE },
  "GET /api/org/[orgId]/channels/[channel]/listings/read": { core: SCREEN_READ },
  "PUT /api/org/[orgId]/channels/[channel]/locations": CH,
  "POST /api/org/[orgId]/channels/[channel]/publish": CH,
  "GET /api/org/[orgId]/channels/[channel]/bulk": { core: "Draws the bulk page's counts and run: a read that draws a screen stays free (bulk-publish D1)." },
  "POST /api/org/[orgId]/channels/[channel]/bulk": CH,
  "GET /api/org/[orgId]/channels/[channel]/bulk/[runId]": { core: "Draws a run's review and progress: a read that draws a screen stays free (bulk-publish D3)." },
  "PATCH /api/org/[orgId]/channels/[channel]/bulk/[runId]": CH,
  "POST /api/org/[orgId]/channels/[channel]/bulk/[runId]/send": CH,
  "PUT /api/org/[orgId]/channels/[channel]/stock-sync": {
    core: "Pausing sync must always work; turning it on refuses in channelStockService.turnOn (D5).",
  },
  "POST /api/org/[orgId]/channels/family": CH,
  "PUT /api/org/[orgId]/channels": {
    core: "Turns Google or Meta on or off. Off is always allowed; on refuses in the handler from the scope (Q4, D7).",
  },
  "GET /api/org/[orgId]/channels/settle/products": { core: SCREEN_READ },
  "POST /api/org/[orgId]/channels/settle": { core: SOURCE },

  "POST /api/org/[orgId]/enhancements/[id]/accept": { core: "A proposal already made is the shop's (Q32)." },
  "POST /api/org/[orgId]/enhancements/[id]/discard": { core: "A proposal already made is the shop's (Q32)." },
  "GET /api/org/[orgId]/enhancements/[id]": { core: "Reading a proposal already made (Q12)." },
  "POST /api/org/[orgId]/enhancements": ENH,
  "POST /api/org/[orgId]/enhancements/styled": ENH,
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
  "PATCH /api/org/[orgId]/products/[id]/archive": { core: FREE },
  "GET /api/org/[orgId]/products/[id]/listings/[channel]/pages": CH,
  "PUT /api/org/[orgId]/products/[id]/listings/[channel]": {
    core: "Saves a listing's own answers, which stay editable so it is ready when switched on (Q5, Q34); sending refuses.",
  },
  "POST /api/org/[orgId]/products/[id]/listings/[channel]": { core: SERVICE },
  "PATCH /api/org/[orgId]/products/[id]": { core: FREE },
  "DELETE /api/org/[orgId]/products/[id]": { core: FREE },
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
  "POST /api/org/[orgId]/products": { core: FREE },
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
  "GET /api/org/[orgId]/notifications": { core: "What needs the shop is told to every member, whatever the plan (notifications-core R3)." },
  "PUT /api/org/[orgId]/notifications/order-updates": { core: "The shop's own order updates to its buyers; WhatsApp is reached only once connected, which Social selling gates (order-updates R1)." },
  "PUT /api/org/[orgId]/notifications/prefs": { core: "A member's own morning-email switch (notifications-core R4)." },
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
  "channels.bulk-suggest": { ...CH, how: SKIPS },
  "channels.bulk-send": { ...CH, how: SKIPS },
  "channels.push-stock": { ...CH, how: "channelStockService.push sends nothing for a shop without Channels (D8, Q9)." },
  "channels.stock-changed": { ...CH, how: "Only queues pushes; each push checks its shop (D8)." },
  "channels.check-stock": { ...CH, how: PASS },
  "channels.check-orders": { ...CH, how: PASS },
  "channels.check-listings": { ...CH, how: "A locked shop's due look is recorded missed, never asked (D8)." },
  "channels.check-listing-problems": { ...CH, how: PASS },
  "channels.maintain": { ...CH, how: "Renews and re-seals every shop's tokens (Q11); health-checks only holders (D5)." },
  "channels.drain-events": {
    core: "Hands on what Meta already sent for a connection that exists; the Social selling lock (Q36) is asserted where a shop connects and acts.",
  },
  "channels.ig-reconcile": {
    feature: FEATURE.SOCIAL_SELLING,
    how: "instagramReconcile.reconcile reads nothing for a shop without Social selling and ends the chain (inbox-instagram Q14).",
  },
  "channels.whatsapp-setup": {
    feature: FEATURE.SOCIAL_SELLING,
    how: "Queued only by a sign-up that has just asserted Social selling (connect-whatsapp D2); a shop that lost it meanwhile has its setup ended, nothing kept (D3).",
  },
  "campaigns.submit-starters": {
    feature: FEATURE.SOCIAL_SELLING,
    how: "Queued by a WhatsApp setup that has just checked Social selling and turned the number Connected (connect-whatsapp D3), and by the daily pass for a number still Connected (whatsapp-sending Q28).",
  },
  "audience.checkout-opt-in": {
    core: "A buyer's own consent from the checkout box (audience Q8), recorded whatever the shop's plan: sending is what Social selling gates, at the send.",
  },
  "audience.import-contacts": {
    core: "Adds a file the route accepted under Social selling (audience D3); contacts arrive Not yet, so nothing is sent and nothing paid is used.",
  },
  "campaigns.wa-send": {
    core: "Takes a send the port already admitted (consent, how-often, spend) to Meta, as inbox.send finishes a reply already pressed; a shop's connection is checked at the call, and settling what Meta charged must happen whatever the plan.",
  },
  "channels.catalogue-begin": {
    feature: FEATURE.SOCIAL_SELLING,
    how: "Queued only by a WhatsApp setup that has just checked Social selling and turned the number Connected (connect-whatsapp D3).",
  },
  "channels.catalogue-replace": {
    feature: FEATURE.SOCIAL_SELLING,
    how: "whatsappCatalogue.handOver asks Social selling first and sends nothing for a shop without it (whatsapp-catalogue-import D4).",
  },
  "channels.catalogue-sync": {
    feature: FEATURE.SOCIAL_SELLING,
    how: "whatsappCatalogue.sync asks Social selling first and sends nothing for a shop without it (whatsapp-catalogue D4).",
  },
  "channels.catalogue-full": {
    feature: FEATURE.SOCIAL_SELLING,
    how: "whatsappCatalogue.full runs the same sync, which asks Social selling first and sends nothing for a shop without it (whatsapp-catalogue D5).",
  },
  "social.catalogue-dirty": {
    core: "Only queues a sync per live catalogue; the sync itself asks Social selling and sends nothing for a shop without it (whatsapp-catalogue D3).",
  },
  "inbox.waiting": { core: "Tells a shop a chat has waited four hours: only threads that came through a connection it already made, whatever the plan now." },
  "inbox.retention": { core: "Deletes chats 90 days after an account is left: a promise to the people in them, whatever the plan." },
  "inbox.send": {
    core: "Sends what a member already pressed Send on behind the Social selling lock (the reply route); a send queued before a lapse finishes, as image.enhance's does.",
  },
  "automations.greet": {
    core: "Sends a greeting the inbound-message sink decided on seconds before, as inbox.send finishes a reply already pressed; automatic replies themselves are the shop's switch (enquiry-autoreplies Q1).",
  },
  "automations.starter-questions": {
    feature: FEATURE.SOCIAL_SELLING,
    how: "autoReplyService.pushStarterQuestions clears the profile's questions for a shop without Social selling rather than offering answers it no longer sends.",
  },
  "channels.meta-retention": { core: "Deletes raw events past 30 days for every account: a promise to the people in them, whatever the plan." },
  "channels.meta-sweep": { core: "Re-asks drains and deletion requests a lost job left behind; each does only what was already owed." },
  "social.publish-due": { core: "Publishes only what the shop scheduled while it held Social selling; schedule is refused without it (the route's lock)." },
  "social.post-sweep": { core: "Re-asks due jobs a lost run left behind; each publishes only what the shop scheduled or released under the routes' lock." },
  "social.connection-ready": { core: "Marks posts already waiting as offered; publishes nothing, and release is refused without Social selling (the route's lock)." },
  "channels.delete-person": { core: "A person's deletion request is the law's and Meta's, whatever any shop's plan." },
  "image.enhance": { core: "Work already queued finishes after a lock (Q12); new work is refused at request." },
  "requests.listing-complaints": { core: "Raised only for holders: channels refuses the listing work that would complain (D5)." },
  "requests.daily": { core: "Its marketplace needs come from channelTypesService.connectedOrgs, which keeps holders only (D5)." },
  "requests.ticket-resolved": { core: "Tells the shop a ticket it already had is resolved." },
  "listing.refresh-completeness": { core: "Readiness advises on every channel whatever the plan (Q5)." },
  "media.sweep": { core: FREE },
  "media.transcode": { core: FREE },
  "notify.send": { core: FREE },
  "notify.digest": { core: "Tells each member what a module already chose to tell the shop; the emitting module is the one gated (notifications-core R1)." },
  "social.retention": { core: "Deletes what is past its keeping time for every shop: a promise to the people in it, whatever the plan (notifications-core Q7)." },
  "notify.wa-fallback": { core: "Emails an order update WhatsApp did not deliver; the switch is the shop's own (order-updates D3)." },
  "notify.deliver": { core: "Sends what a module already chose to tell the shop; the emitting module is the one gated (notifications-core R1)." },
  "org.email-changed": { core: FREE },
  "payment.reconcile": { core: FREE },
  "fulfilment.sweep": { core: FREE },
  "ping": { core: "The worker's own health check." },
};
