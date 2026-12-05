import { z } from "zod";
import { registerJob } from "@server/shared/jobs/jobs.registry";
import { askCompleteness } from "@server/listing/completeness.queue";
import { orgChannelService } from "@server/listing/org-channel.service";
import { registerSchedule } from "@server/shared/jobs/jobs.schedule";
import { adminOrgService } from "@server/catalog/org.service";

import { instagramConnection } from "./instagram-connection.service";
import { whatsappConnection } from "./whatsapp-connection.service";
import { whatsappSetup } from "./whatsapp-setup.service";
import { whatsappSetupSpec } from "./whatsapp-setup.job";
import { whatsappCatalogue } from "./whatsapp-catalogue/catalogue-sync.service";
import { catalogueFullSpec, catalogueReplaceSpec, catalogueSyncSpec } from "./whatsapp-catalogue/catalogue-sync.job";
import { catalogueDirtySpec } from "@server/shared/jobs/catalogue-dirty.job";
import { catalogueBeginSpec, submitStartersSpec } from "@server/shared/jobs/whatsapp-handoff.job";
import { connectionPassesRepository } from "./channel-connection-passes.repository";
import { channelConnectionService } from "./channel-connection.service";
import { channelImportService } from "./channel-import.service";
import { listingReadSpec } from "./listing-read.job";
import { channelSettleService } from "./channel-settle.service";
import { listingPhotosSpec } from "./listing-photos.job";
import { channelFactsService } from "./channel-facts.service";
import { listingFactsSpec } from "./listing-facts.job";
import { pushStockSpec } from "@server/shared/jobs/push-stock.job";
import { stockChangedSpec } from "@server/shared/jobs/stock-changed.job";
import { channelStockService } from "./channel-stock.service";
import { channelOrdersService } from "./channel-orders.service";
import { platformListingService } from "./platform-listing.service";
import { listingPublishService } from "./listing-publish.service";
import { checkListingsSpec, enqueueListingCheck, publishListingSpec } from "./listing-publish.job";
import { bulkSendSpec, bulkSuggestSpec } from "./bulk-run.job";
import { bulkRunService } from "./bulk-run.service";
import { checkListingProblemsSpec } from "./listing-problems.job";
import { channelCatalogueReader } from "./channel-catalogue.service";
import { MARKETPLACE_CHANNELS } from "./channel-connection.types";
import { SOCIAL_PLATFORM } from "./social/types";
import { CHANNEL, CHANNELS } from "@server/shared/channels";
import { requestsDailySpec } from "@server/shared/jobs/listing-complaints.job";
import { listingProblemsService } from "./listing-problems.service";
import { checkOrdersSpec, checkStockSpec, ORDERS_CHECK_EVERY_SECONDS } from "./stock-checks.job";
import { enqueue, enqueueLater } from "@server/shared/jobs/jobs.enqueue";
import { socialRetentionSpec } from "@server/shared/jobs/social-retention.job";
import { prisma } from "@server/shared/prisma";
import { channelPlan } from "./channel-plan";
import { drainEventsSpec } from "./meta-drain.job";
import { metaDrainService } from "./meta-drain.service";
import { deletePersonSpec } from "./data-deletion.job";
import { metaCallbacksService } from "./meta-callbacks.service";
import "./channels.sinks";
import { metaRetentionSpec, metaSweepSpec } from "./meta-upkeep.job";
import { postSweepSpec } from "@server/shared/jobs/social-posts.job";
import { metaUpkeepService } from "./meta-upkeep.service";
import { instagramReconcileSpec } from "./instagram-reconcile.job";
import { instagramReconcile } from "./instagram-reconcile.service";
import { seal } from "@server/shared/seal/seal";

/**
 * A shop without Channels: the job ends succeeded with a skip, never failed or retried, since a lock
 * is a decision, not a fault (subscriptions/feature-access D8).
 */
async function lockedSkip(type: string, jobId: string, orgId: string): Promise<boolean> {
  if (await channelPlan.can(orgId)) return false;
  console.log(`[jobs] ${type} ${jobId}: skipped, Channels is off for ${orgId}`);
  return true;
}

/**
 * A shop's listing read (channel-import D3): one per connection at a time, claimed inside the
 * service. A busy marketplace throws, so the queue's retries resume it; rows already read stay.
 */
export const listingReadJob = registerJob({
  ...listingReadSpec,
  handler: async ({ jobId, payload }) => {
    // A WhatsApp catalogue read is Social selling's, not Channels' (whatsapp-catalogue-import D1).
    const source = await channelImportService.mayRead(payload.connectionId);
    if (!source || !source.allowed) {
      console.log(`[jobs] channels.read-listings ${jobId}: skipped, ${source ? "plan is off" : "no connection"} for ${payload.orgId}`);
      return;
    }
    const outcome = await channelImportService.runRead(payload.connectionId);
    if (source.channel === SOCIAL_PLATFORM.WHATSAPP) {
      console.log(`[jobs] channels.read-listings ${jobId}: ${JSON.stringify({ connection: payload.connectionId, ...outcome })}`);
      return;
    }
    // A listing linked by its SKU fills its product once, like one settled by hand (marketplace-facts Q36).
    await channelFactsService.fillUnread(payload.connectionId).catch((error: unknown) => {
      console.error(`[channels] facts fill not queued for ${payload.connectionId}: ${error instanceof Error ? error.name : "error"}`);
    });
    // Each newly linked listing gets its platform listing with what is live (channel-listings D3).
    await platformListingService.ensureForConnection(payload.connectionId).catch((error: unknown) => {
      console.error(`[channels] platform listings not made for ${payload.connectionId}: ${error instanceof Error ? error.name : "error"}`);
    });
    console.log(`[jobs] channels.read-listings ${jobId}: ${JSON.stringify({ connection: payload.connectionId, ...outcome })}`);
  },
});

/** Once a day (channel-connectors D7): connections change on a scale of days, not minutes. */
export const CHANNELS_MAINTAIN_INTERVAL_SECONDS = 86_400;

/**
 * Keeps every live marketplace connection healthy without anyone visiting the page: one cheap read
 * behind "Last checked", Flipkart's refresh token renewed before its 180 days run out (hazard 2),
 * and tokens re-sealed under the current key after a key is added. Suspended shops are skipped
 * (decision Q11). Every run reports, including the quiet ones.
 */
export const channelsMaintainJob = registerJob({
  type: "channels.maintain",
  schema: z.object({}),
  handler: async ({ jobId }) => {
    const isSuspended = async (orgId: string) => {
      try {
        return (await adminOrgService.getOrg(orgId)).isBlocked === true;
      } catch {
        return true;
      }
    };
    const summary = await channelConnectionService.maintain(isSuspended);
    // Instagram's 60-day tokens renewed and accounts checked; the marketplace pass skips social rows (connect-instagram D2, Q17).
    const instagram = await instagramConnection.maintain(isSuspended).catch((error: unknown) => {
      console.error(`[channels] instagram pass failed: ${error instanceof Error ? error.name : "error"}`);
      return null;
    });
    if (instagram) console.log(`[jobs] channels.maintain ${jobId}: instagram ${JSON.stringify(instagram)}`);
    // WhatsApp numbers' health read, and any setup whose job was lost ended (connect-whatsapp D5, Q27).
    const whatsapp = await whatsappConnection.maintain(isSuspended).catch((error: unknown) => {
      console.error(`[channels] whatsapp pass failed: ${error instanceof Error ? error.name : "error"}`);
      return null;
    });
    if (whatsapp) console.log(`[jobs] channels.maintain ${jobId}: whatsapp ${JSON.stringify(whatsapp)}`);
    // A connected number whose catalogue never began (a lost or early hand-over) is asked again (connect-whatsapp Q31).
    const asked = await connectionPassesRepository
      .liveSocial(SOCIAL_PLATFORM.WHATSAPP)
      .then((rows) => whatsappCatalogue.askMissing(rows))
      .catch((error: unknown) => {
        console.error(`[channels] catalogue ask failed: ${error instanceof Error ? error.name : "error"}`);
        return 0;
      });
    if (asked > 0) console.log(`[jobs] channels.maintain ${jobId}: catalogue begun again for ${asked}`);
    // Each connected number's templates looked at once a day: statuses, missing starters (whatsapp-sending Q28).
    const looked = await connectionPassesRepository
      .liveSocial(SOCIAL_PLATFORM.WHATSAPP)
      .then(async (rows) => {
        for (const row of rows) await enqueue(prisma, submitStartersSpec, { orgId: row.orgId, connectionId: row.id });
        return rows.length;
      })
      .catch((error: unknown) => {
        console.error(`[channels] template look failed: ${error instanceof Error ? error.name : "error"}`);
        return 0;
      });
    if (looked > 0) console.log(`[jobs] channels.maintain ${jobId}: templates looked at for ${looked}`);
    // Each live catalogue's full pass tonight, at its own minute (whatsapp-catalogue D5).
    await whatsappCatalogue.scheduleFull().catch((error: unknown) => {
      console.error(`[channels] catalogue full pass not queued: ${error instanceof Error ? error.name : "error"}`);
    });
    // Stock sync's daily check, and a restart of the order check if its chain stopped (inventory-sync Q23).
    await enqueue(prisma, checkStockSpec, {});
    await enqueueLater(prisma, checkOrdersSpec, {}, { afterSeconds: 0, onePerSeconds: ORDERS_CHECK_EVERY_SECONDS });
    // Meta's raw events aged out and lost work re-asked (meta-foundation D10), as jobs of their own so
    // one failing never stops the pass; shop data keys re-wrapped after a key-ring rotation (ADR-0089).
    await enqueue(prisma, metaRetentionSpec, {});
    await enqueue(prisma, metaSweepSpec, {});
    // The daily post sweep (post-composer Q17), beside the one queued after each post's time.
    await enqueue(prisma, postSweepSpec, {});
    // Social selling's other aged rows, the hub's among them (social-selling D15, notifications-core D7).
    await enqueue(prisma, socialRetentionSpec, {});
    const rewrap = await seal.rewrapStale().catch((error: unknown) => {
      console.error(`[channels] data key re-wrap failed: ${error instanceof Error ? error.name : "error"}`);
      return null;
    });
    if (rewrap && rewrap.rewrapped + rewrap.failed > 0) console.log(`[channels] data keys re-wrapped: ${JSON.stringify(rewrap)}`);
    // Platform listings for anything linked since, and one more look at listings still waiting (marketplace-publish D5).
    await platformListingService.ensureForAll().catch((error: unknown) => console.error(`[channels] platform listings pass failed: ${error instanceof Error ? error.name : "error"}`));
    await listingPublishService.daily();
    // Each marketplace's own types and fields, read through the home brand (listing-model/channel-catalogue D2).
    // Every marketplace; one that publishes no definitions (Flipkart) reads nothing (D3).
    // Its counts are logged: a pass that read nothing looks healthy otherwise.
    for (const channel of MARKETPLACE_CHANNELS) {
      const r = await channelCatalogueReader.refresh(channel).catch((error: unknown) => {
        console.error(`[channels] catalogue refresh failed: ${error instanceof Error ? error.name : "error"}`);
        return null;
      });
      if (r) console.log(`[jobs] channels.maintain ${jobId}: catalogue ${channel} ${r.skipped ? `skipped (${r.skipped})` : `read ${r.read}, failed ${r.failed}, changed ${r.changes.length}`}`);
      // A channel that now asks more makes its shops' products less complete (dynamic-form D3, R6).
      if (r && r.changes.length > 0) await askCompleteness(await orgChannelService.orgsSellingOn(channel));
    }
    // The daily completeness sweep (dynamic-form Q11): a shop whose ask after a write was lost heals within a
    // day. Folded into this daily run rather than a fifth schedule (JOBS_MAX_SCHEDULES).
    const orgsSelling = [...new Set((await Promise.all(CHANNELS.filter((c) => c !== CHANNEL.STORE).map((c) => orgChannelService.orgsSellingOn(c)))).flat())];
    await askCompleteness(orgsSelling);
    // What each marketplace says stops a listing now, for every shop in one run (marketplace-publish Q23).
    await enqueue(prisma, checkListingProblemsSpec, {});
    // Setup requests: close what is now set up, raise missing categories (setup-requests D9).
    await enqueue(prisma, requestsDailySpec, {});
    await channelFactsService.fillUnreadAll().catch((error: unknown) => console.error(`[channels] facts fill pass failed: ${error instanceof Error ? error.name : "error"}`));
    console.log(
      `[jobs] channels.maintain ${jobId}: checked ${summary.checked}, renewed ${summary.renewed}, ` +
        `resealed ${summary.resealed}, needs reconnect ${summary.needsReconnect}, ` +
        `unreachable ${summary.unreachable}, skipped ${summary.skipped}, Channels off ${summary.locked}`,
    );
  },
});

registerSchedule(channelsMaintainJob, {}, CHANNELS_MAINTAIN_INTERVAL_SECONDS);

/** A claimed WhatsApp number made ready (connect-whatsapp D3). A temporary failure throws, so the queue retries it. */
export const whatsappSetupJob = registerJob({
  ...whatsappSetupSpec,
  handler: async ({ jobId, payload }) => {
    const outcome = await whatsappSetup.run(payload.connectionId);
    console.log(`[jobs] channels.whatsapp-setup ${jobId}: ${JSON.stringify({ connection: payload.connectionId, outcome })}`);
  },
});

/** The WhatsApp catalogue made or found, attached, switched on, then synced (whatsapp-catalogue D6). A temporary failure throws. */
export const catalogueBeginJob = registerJob({
  ...catalogueBeginSpec,
  handler: async ({ jobId, payload }) => {
    const outcome = await whatsappCatalogue.begin(payload.connectionId);
    console.log(`[jobs] channels.catalogue-begin ${jobId}: ${JSON.stringify({ connection: payload.connectionId, outcome })}`);
  },
});

/** One number's catalogue brought in step (whatsapp-catalogue D4). A batch still with Meta throws, so the queue polls it again. */
export const catalogueSyncJob = registerJob({
  ...catalogueSyncSpec,
  handler: async ({ jobId, payload }) => {
    const outcome = await whatsappCatalogue.sync(payload.connectionId);
    console.log(`[jobs] channels.catalogue-sync ${jobId}: ${JSON.stringify({ connection: payload.connectionId, ...outcome })}`);
  },
});

/** whatsapp-catalogue-import's Done: the settled catalogue replaced by our products (import D4). A busy number or a batch still with Meta throws, so the queue tries again; the last try reopens the settle first (import Q14). */
export const catalogueReplaceJob = registerJob({
  ...catalogueReplaceSpec,
  handler: async ({ jobId, payload, lastTry }) => {
    const outcome = await whatsappCatalogue.handOver(payload.connectionId, new Date(), payload.skipped === true, lastTry === true);
    console.log(`[jobs] channels.catalogue-replace ${jobId}: ${JSON.stringify({ connection: payload.connectionId, ...outcome })}`);
  },
});

/** One number's nightly full pass (whatsapp-catalogue D5). A sync holding the lane throws, so the queue tries again. */
export const catalogueFullJob = registerJob({
  ...catalogueFullSpec,
  handler: async ({ jobId, payload }) => {
    const outcome = await whatsappCatalogue.full(payload.connectionId);
    console.log(`[jobs] channels.catalogue-full ${jobId}: ${JSON.stringify({ connection: payload.connectionId, ...outcome })}`);
  },
});

/** A shop's products or offers changed: a sync for each of its live catalogues (whatsapp-catalogue D3). */
export const catalogueDirtyJob = registerJob({
  ...catalogueDirtySpec,
  handler: async ({ jobId, payload }) => {
    const queued = await whatsappCatalogue.dirty(payload.orgId);
    if (queued > 0) console.log(`[jobs] social.catalogue-dirty ${jobId}: ${queued} catalogues to sync`);
  },
});

/** A settled listing's photos onto its product (product-merge D6). A photo that fails is counted, not retried here. */
export const listingPhotosJob = registerJob({
  ...listingPhotosSpec,
  handler: async ({ jobId, payload }) => {
    // A WhatsApp item's photos are Social selling's to copy (whatsapp-catalogue-import Q7).
    if (!(await channelImportService.mayActOnListing(payload.orgId, payload.listingId))) {
      console.log(`[jobs] channels.copy-listing-photos ${jobId}: skipped, plan is off for ${payload.orgId}`);
      return;
    }
    const outcome = await channelSettleService.copyPhotos(payload);
    console.log(`[jobs] channels.copy-listing-photos ${jobId}: ${JSON.stringify({ listing: payload.listingId, ...outcome })}`);
  },
});

/** A linked listing's facts onto its product (marketplace-facts D7): only what is still empty. */
export const listingFactsJob = registerJob({
  ...listingFactsSpec,
  handler: async ({ jobId, payload }) => {
    if (await lockedSkip("channels.fill-facts", jobId, payload.orgId)) return;
    const outcome = await channelFactsService.run(payload);
    console.log(`[jobs] channels.fill-facts ${jobId}: ${JSON.stringify({ listing: payload.listingId, ...outcome })}`);
  },
});

/** A stock change, kept to the products a marketplace with sync on lists (inventory-sync Q27). */
export const stockChangedJob = registerJob({
  ...stockChangedSpec,
  handler: async ({ jobId, payload }) => {
    const queued = await channelStockService.pushChanged(payload.products);
    // The WhatsApp catalogue shows the buy button's stock answer (whatsapp-catalogue D3).
    await whatsappCatalogue.stockMoved(payload.products.map((p) => p.productId));
    if (queued > 0) console.log(`[jobs] channels.stock-changed ${jobId}: ${queued} of ${payload.products.length} products to push`);
  },
});

/** A product's stock changed: its count goes to every marketplace with sync on (inventory-sync D2, D3). */
export const pushStockJob = registerJob({
  ...pushStockSpec,
  handler: async ({ jobId, payload }) => {
    const outcome = await channelStockService.push(payload.productId);
    if (outcome.sent > 0) console.log(`[jobs] channels.push-stock ${jobId}: ${JSON.stringify({ product: payload.productId, ...outcome })}`);
  },
});

/**
 * Sales and cancellations on each marketplace with stock sync on (inventory-sync D4). A run claims
 * the connections due, enqueues the next run before checking them, and stops when none was due (Q23).
 */
export const checkOrdersJob = registerJob({
  ...checkOrdersSpec,
  handler: async ({ jobId }) => {
    const checked = await channelOrdersService.checkDue(() =>
      enqueueLater(prisma, checkOrdersSpec, {}, { afterSeconds: ORDERS_CHECK_EVERY_SECONDS, onePerSeconds: ORDERS_CHECK_EVERY_SECONDS }),
    );
    if (checked > 0) console.log(`[jobs] channels.check-orders ${jobId}: ${checked} connections`);
  },
});

/** Every linked listing's count read and put back where it was changed by hand (inventory-sync D5). */
export const checkStockJob = registerJob({
  ...checkStockSpec,
  handler: async ({ jobId }) => {
    const checked = await channelStockService.dailyCheckAll();
    if (checked > 0) console.log(`[jobs] channels.check-stock ${jobId}: ${checked} connections`);
  },
});

/** One listing's reviewed changes to its marketplace (marketplace-publish D3, D4). A busy marketplace throws, so the queue retries. */
export const publishListingJob = registerJob({
  ...publishListingSpec,
  handler: async ({ jobId, payload }) => {
    if (await lockedSkip("channels.publish-listing", jobId, payload.orgId)) return;
    const outcome = await listingPublishService.send(payload.listingId);
    console.log(`[jobs] channels.publish-listing ${jobId}: ${JSON.stringify({ listing: payload.listingId, ...outcome })}`);
  },
});

/** A bulk run's page suggestions, a batch at a time (bulk-publish D2). A busy marketplace throws, so the queue retries. */
export const bulkSuggestJob = registerJob({
  ...bulkSuggestSpec,
  handler: async ({ jobId, payload }) => {
    if (await lockedSkip("channels.bulk-suggest", jobId, payload.orgId)) return;
    const outcome = await bulkRunService.suggest(payload.runId);
    console.log(`[jobs] channels.bulk-suggest ${jobId}: ${JSON.stringify({ run: payload.runId, ...outcome })}`);
  },
});

/** A bulk run's send, a batch at a time through marketplace-publish's own claim (bulk-publish D3). */
export const bulkSendJob = registerJob({
  ...bulkSendSpec,
  handler: async ({ jobId, payload }) => {
    if (await lockedSkip("channels.bulk-send", jobId, payload.orgId)) return;
    const outcome = await bulkRunService.advance(payload.runId);
    console.log(`[jobs] channels.bulk-send ${jobId}: ${JSON.stringify({ run: payload.runId, ...outcome })}`);
  },
});

/** The marketplaces' answers to what was sent (marketplace-publish D5, Q22): runs again when the next look falls due. */
export const checkListingsJob = registerJob({
  ...checkListingsSpec,
  handler: async ({ jobId }) => {
    const checked = await listingPublishService.checkDue((afterSeconds) =>
      enqueueListingCheck(prisma, afterSeconds),
    );
    if (checked > 0) console.log(`[jobs] channels.check-listings ${jobId}: ${checked} listings`);
  },
});

/** Every connected account's listings with errors, read once a day and recorded in one write (marketplace-publish Q23). */
export const checkListingProblemsJob = registerJob({
  ...checkListingProblemsSpec,
  handler: async ({ jobId }) => {
    const outcome = await listingProblemsService.checkAll();
    console.log(`[jobs] channels.check-listing-problems ${jobId}: ${JSON.stringify(outcome)}`);
  },
});

/** Meta's stored events for one connection, handed on in order (ADR-0088); asks again while events remain. */
export const drainEventsJob = registerJob({
  ...drainEventsSpec,
  handler: async ({ payload }) => {
    const result = await metaDrainService.drain(payload.connectionId);
    if (result.retryAfterSeconds !== null) {
      await metaDrainService.request(payload.connectionId, payload.orgId, result.retryAfterSeconds);
    }
  },
});

/** Instagram's conversations re-read for missed messages (inbox-instagram D5); queues its own next run while active. */
export const instagramReconcileJob = registerJob({
  ...instagramReconcileSpec,
  handler: async ({ jobId, payload }) => {
    const outcome = await instagramReconcile.reconcile(payload.connectionId, {
      since: new Date(payload.since),
      after: payload.after ?? null,
      sweepStartedAt: payload.sweepStartedAt ? new Date(payload.sweepStartedAt) : null,
    });
    console.log(`[jobs] channels.ig-reconcile ${jobId}: ${JSON.stringify(outcome)}`);
  },
});

/** A person Meta asked us to forget: every registered domain forgets them, then the request is done (meta-foundation D7). */
export const deletePersonJob = registerJob({
  ...deletePersonSpec,
  handler: async ({ payload }) => {
    await metaCallbacksService.runDeletion(payload.requestId);
  },
});

/** Raw Meta events past 30 days deleted in batches (meta-foundation R11, Q2), then every registered retainer. */
export const metaRetentionJob = registerJob({
  ...metaRetentionSpec,
  handler: async ({ jobId }) => {
    console.log(`[jobs] channels.meta-retention ${jobId}: ${JSON.stringify(await metaUpkeepService.retention())}`);
    // Consent history and the rest each domain registered (social-selling D15).
    console.log(`[jobs] channels.meta-retention ${jobId}: ${JSON.stringify(await metaUpkeepService.retainers())}`);
  },
});

/** Drains and deletion requests a lost job left waiting, asked again (social-selling A-D10). */
export const metaSweepJob = registerJob({
  ...metaSweepSpec,
  handler: async ({ jobId }) => {
    console.log(`[jobs] channels.meta-sweep ${jobId}: ${JSON.stringify(await metaUpkeepService.sweep())}`);
  },
});
