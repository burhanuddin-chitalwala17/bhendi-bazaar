import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { prisma } from "@server/shared/prisma";
import { productService } from "@server/catalog/product.service";
import { BULK_SKIP_REASON } from "@server/catalog/product-bulk.types";

import { BULK_BATCH, bulkSendSpec, bulkSuggestSpec } from "./bulk-run.job";
import { pageSuggestion, sendRefusal } from "./bulk-plan";
import {
  BULK_ITEM_REASON,
  BULK_OUTCOME,
  BULK_RUN_ACTION,
  BULK_RUN_STATE,
  BULK_SEND_REFUSAL,
  type BulkItemReason,
  type BulkOutcome,
  type BulkRunAction,
  type BulkRunDTO,
  type BulkRunState,
  type BulkSendResultDTO,
} from "./bulk-publish.types";
import { marketplacePlan } from "./bulk-publish.service";
import { bulkRunRepository, type BulkRunItemRow, type BulkRunRow, type NewBulkItem } from "./bulk-run.repository";
import { channelPlan } from "./channel-plan";
import { CONNECTION_STATE, isMarketplaceChannel, type MarketplaceChannel } from "./channel-connection.types";
import { channelListingReads } from "./channel-listing.read.repository";
import { listingCreateService } from "./listing-create.service";
import { listingPublishService } from "./listing-publish.service";
import { platformListingRepository } from "./platform-listing.repository";
import { connectionFor } from "./platform-listing.service";
import { CREATE_MODE, PUBLISH_REFUSAL, PUBLISH_STATE, type CreateMode, type ListingField } from "./platform-listing.types";
import { providerFor } from "./providers";
import { MarketplaceUnavailableError } from "./providers/marketplace-provider";

/**
 * A shop's whole range onto a marketplace in one sitting (bulk-publish D2, D3): a run of the ready products as new
 * listings and the waiting changes, pages suggested by barcode, ticked on a review, then each ticked product handed to
 * marketplace-publish's own claim and send (Q3: no second way to send). WhatsApp adds its products by itself (R7).
 */

/** A change to a run under review, at the version the screen read. */
export type BulkRunChange =
  | { kind: "tick"; ticked: boolean; productIds?: string[]; action?: BulkRunAction }
  | { kind: "page"; productId: string; mode: CreateMode; targetExternalId: string | null }
  | { kind: "accept_all" };

type Item = { productId: string; outcome: BulkOutcome; reason: BulkItemReason | null };

const SENDABLE = new Set<string>([PUBLISH_STATE.IDLE, PUBLISH_STATE.ATTENTION, PUBLISH_STATE.UNANSWERED]);

async function thereOn(connectionId: string): Promise<Set<string>> {
  const [listed, sent] = await Promise.all([channelListingReads.productIdsListedOn(connectionId), channelListingReads.productIdsSentOn(connectionId)]);
  return new Set([...listed, ...sent]);
}

async function runOf(orgId: string, runId: string, channel: string): Promise<BulkRunRow> {
  const run = await bulkRunRepository.find(orgId, runId);
  if (!run || run.channel !== channel) throw new NotFoundError("Run");
  return run;
}

async function view(run: BulkRunRow): Promise<BulkRunDTO> {
  const [items, products] = await Promise.all([bulkRunRepository.items(run.id), productService.forBulk(run.orgId)]);
  const names = new Map(products.map((p) => [p.id, { name: p.name, family: p.familyId !== null }]));
  const creates = items.filter((i) => i.action === BULK_RUN_ACTION.CREATE);
  const ticked = items.filter((i) => i.ticked);
  const started = run.state === BULK_RUN_STATE.SENDING || run.state === BULK_RUN_STATE.DONE;
  return {
    id: run.id,
    source: run.channel as MarketplaceChannel,
    state: run.state as BulkRunState,
    version: run.reviewedVersion,
    createsHere: providerFor(run.channel as MarketplaceChannel).listingRules.canCreate,
    suggested: { done: creates.filter((i) => i.createMode !== null).length, of: creates.length },
    progress: { done: started ? ticked.filter((i) => i.outcome !== BULK_OUTCOME.WAITING).length : 0, of: ticked.length },
    items: items.map((i) => ({
      productId: i.productId,
      name: names.get(i.productId)?.name ?? "",
      action: i.action as BulkRunAction,
      ticked: i.ticked,
      page: i.action === BULK_RUN_ACTION.CREATE && i.createMode
        ? { mode: i.createMode as CreateMode, externalId: i.targetExternalId, title: i.pageTitle, family: names.get(i.productId)?.family ?? false, chosen: i.pageChosen }
        : null,
      fields: Array.isArray(i.fields) ? (i.fields as string[]) : [],
      outcome: i.outcome as BulkOutcome,
      reason: i.reason as BulkItemReason | null,
    })),
  };
}

/** New listings' drafts, on the page the shop chose; a family's member goes under its family's page (Q2, marketplace-publish Q11). */
async function draftCreates(run: BulkRunRow, channel: MarketplaceChannel, creates: readonly BulkRunItemRow[], families: ReadonlyMap<string, string>): Promise<{ drafted: string[]; outcomes: Item[] }> {
  const drafted: string[] = [];
  const outcomes: Item[] = [];
  const familiesStarted = new Set<string>();
  for (const item of creates) {
    const familyId = families.get(item.productId);
    try {
      if (familyId) {
        const parent = await platformListingRepository.forFamily(run.connectionId, familyId);
        if (!parent && !familiesStarted.has(familyId)) await listingCreateService.startFamily(run.orgId, familyId, channel);
        else if (parent) await listingCreateService.startDraft(run.orgId, item.productId, channel, { mode: CREATE_MODE.NEW, targetExternalId: null });
        familiesStarted.add(familyId);
      } else {
        await listingCreateService.startDraft(run.orgId, item.productId, channel, { mode: item.createMode as CreateMode, targetExternalId: item.targetExternalId });
      }
      drafted.push(item.productId);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      // A mirror found since the review means the product is there already (R6); anything else is gone.
      outcomes.push({ productId: item.productId, outcome: error instanceof ConflictError ? BULK_OUTCOME.SKIPPED : BULK_OUTCOME.REFUSED, reason: error instanceof ConflictError ? BULK_ITEM_REASON.ALREADY_THERE : BULK_ITEM_REASON.GONE });
    }
  }
  // Each family's own page is sent first; its members' sends wait for it (marketplace-publish D7).
  for (const familyId of familiesStarted) {
    const parent = await platformListingRepository.forFamily(run.connectionId, familyId);
    if (parent && parent.sent === null && SENDABLE.has(parent.publishState)) {
      await listingPublishService.publish(run.orgId, channel, [{ id: parent.id, version: parent.version, fields: [] }]);
    }
  }
  return { drafted, outcomes };
}

export const bulkRunService = {
  /** The run the page shows: the latest one not set aside, or null before the first. */
  async current(orgId: string, source: string): Promise<BulkRunDTO | null> {
    if (!isMarketplaceChannel(source)) return null;
    const run = await bulkRunRepository.latest(orgId, source);
    return run ? await view(run) : null;
  },

  async get(orgId: string, channel: string, runId: string): Promise<BulkRunDTO> {
    return await view(await runOf(orgId, runId, channel));
  },

  /**
   * A run from what is true now (D3): every ready product as a new listing, every listing with changes waiting as a
   * change, all ticked. A run still at work is answered instead. Amazon's pages are then suggested in the background (D2).
   */
  async start(orgId: string, source: string): Promise<BulkRunDTO> {
    await channelPlan.assert(orgId);
    if (!isMarketplaceChannel(source)) throw new NotFoundError("Channel");
    const { connection, channel } = await connectionFor(orgId, source);
    if (connection.state !== CONNECTION_STATE.CONNECTED) throw new ConflictError("Reconnect this channel first.");
    const createsHere = providerFor(channel).listingRules.canCreate;
    const [plan, review, products] = await Promise.all([
      marketplacePlan(orgId, channel, connection.id),
      listingPublishService.review(orgId, channel),
      productService.forBulk(orgId),
    ]);
    const seen = new Map(products.map((p) => [p.id, p]));
    const items: NewBulkItem[] = [];
    // A marketplace whose products are made in its own seller hub takes changes only (R8).
    if (createsHere) {
      for (const id of plan.readyIds) items.push({ productId: id, action: BULK_RUN_ACTION.CREATE, listingVersion: null, fields: null, productSeenAt: seen.get(id)!.updatedAt });
    }
    for (const listing of review.listings) {
      const product = listing.productId ? seen.get(listing.productId) : undefined;
      if (!product || listing.creating || product.archivedAt) continue;
      items.push({ productId: product.id, action: BULK_RUN_ACTION.UPDATE, listingVersion: listing.version, fields: listing.changes.map((c) => c.field), productSeenAt: product.updatedAt });
    }
    const suggesting = items.some((i) => i.action === BULK_RUN_ACTION.CREATE);
    const run = await prisma.$transaction(async (tx) => {
      const made = await bulkRunRepository.create(
        { orgId, channel, connectionId: connection.id, state: suggesting ? BULK_RUN_STATE.SUGGESTING : BULK_RUN_STATE.REVIEWING },
        items,
        tx,
      );
      if (made.created && suggesting) await enqueue(tx, bulkSuggestSpec, { runId: made.run.id, orgId });
      return made.run;
    });
    return await view(run);
  },

  /** Ticks, a page choice, or Accept all suggestions (R3, R4), only at the version the screen read. */
  async change(orgId: string, channel: string, runId: string, version: number, change: BulkRunChange): Promise<BulkRunDTO> {
    await channelPlan.assert(orgId);
    const run = await runOf(orgId, runId, channel);
    await prisma.$transaction(async (tx) => {
      if (!(await bulkRunRepository.bump(run.id, version, tx))) throw new ConflictError("This review changed. Review again.");
      if (change.kind === "tick") await bulkRunRepository.tick(run.id, { productIds: change.productIds, action: change.action }, change.ticked, tx);
      else if (change.kind === "accept_all") await bulkRunRepository.acceptAll(run.id, tx);
      else {
        const target = change.mode === CREATE_MODE.OFFER ? change.targetExternalId : null;
        if (change.mode === CREATE_MODE.OFFER && !target) throw new ConflictError("Choose the page to sell on.");
        if ((await bulkRunRepository.choosePage(run.id, change.productId, { mode: change.mode, targetExternalId: target }, tx)) === 0) throw new NotFoundError("Product");
      }
    });
    return await view(await runOf(orgId, runId, channel));
  },

  /**
   * Send what is ticked (R4–R6): only the version reviewed, nothing already there, nothing saved since the review.
   * The run is claimed and its send enqueued in one transaction; the products go in the background.
   */
  async send(orgId: string, channel: string, runId: string, version: number): Promise<BulkSendResultDTO> {
    await channelPlan.assert(orgId);
    const run = await runOf(orgId, runId, channel);
    if (run.state !== BULK_RUN_STATE.REVIEWING || run.reviewedVersion !== version) return { refused: BULK_SEND_REFUSAL.CHANGED, stale: 0, sending: 0 };
    const { connection } = await connectionFor(orgId, run.channel);
    if (connection.state !== CONNECTION_STATE.CONNECTED) return { refused: BULK_SEND_REFUSAL.NOT_CONNECTED, stale: 0, sending: 0 };
    const [items, there, products] = await Promise.all([bulkRunRepository.items(run.id), thereOn(connection.id), productService.forBulk(orgId)]);
    const savedAt = new Map(products.map((p) => [p.id, p.updatedAt]));
    const ticked = items.filter((i) => i.ticked && i.outcome === BULK_OUTCOME.WAITING);
    // A product deleted since is the send's to mark gone, never a stale review the shop cannot clear.
    const stale = ticked.filter((i) => (savedAt.get(i.productId)?.getTime() ?? 0) > i.productSeenAt.getTime()).length;
    const refused = sendRefusal(items, there, stale);
    if (refused) return { refused, stale: refused === BULK_SEND_REFUSAL.STALE ? stale : 0, sending: 0 };
    const claimed = await prisma.$transaction(async (tx) => {
      if (!(await bulkRunRepository.claimSend(run.id, version, new Date(), tx))) return false;
      await enqueue(tx, bulkSendSpec, { runId: run.id, orgId });
      return true;
    });
    return claimed ? { refused: null, stale: 0, sending: ticked.length } : { refused: BULK_SEND_REFUSAL.CHANGED, stale: 0, sending: 0 };
  },

  /** One batch of page suggestions (D2): by barcode through listing-create's own search; the next batch queued until none is left. */
  async suggest(runId: string): Promise<{ state: string; suggested: number }> {
    const run = await bulkRunRepository.byId(runId);
    if (!run || run.state !== BULK_RUN_STATE.SUGGESTING) return { state: "skipped", suggested: 0 };
    await bulkRunRepository.touch(run.id);
    const batch = await bulkRunRepository.unsuggested(run.id, BULK_BATCH);
    const products = new Map((await productService.forBulk(run.orgId)).map((p) => [p.id, p]));
    for (const item of batch) {
      const product = products.get(item.productId);
      let found: Awaited<ReturnType<typeof listingCreateService.findPages>> = [];
      if (product?.barcode && !product.familyId) {
        try {
          found = await listingCreateService.findPages(run.orgId, item.productId, run.channel);
        } catch (error) {
          // A busy marketplace is asked again by the queue; any other failure leaves the product a new page, which the shop can change.
          if (error instanceof MarketplaceUnavailableError) throw error;
          console.error(`[channels] page search for run ${run.id} failed: ${error instanceof Error ? error.name : "error"}`);
        }
      }
      await bulkRunRepository.suggest(item.id, pageSuggestion({ familyId: product?.familyId ?? null }, found));
    }
    if (batch.length === BULK_BATCH) await enqueue(prisma, bulkSuggestSpec, { runId: run.id, orgId: run.orgId });
    else await bulkRunRepository.endSuggesting(run.id);
    return { state: BULK_RUN_STATE.SUGGESTING, suggested: batch.length };
  },

  /**
   * One batch of the send (D3): each ticked product's listing claimed through marketplace-publish at what was reviewed,
   * its outcome recorded, the next batch queued. A product saved since the review or already there is left (R6).
   */
  async advance(runId: string): Promise<{ state: string; taken: number }> {
    const run = await bulkRunRepository.byId(runId);
    if (!run || run.state !== BULK_RUN_STATE.SENDING || !isMarketplaceChannel(run.channel)) return { state: "skipped", taken: 0 };
    const channel = run.channel;
    await bulkRunRepository.touch(run.id);
    const batch = await bulkRunRepository.waiting(run.id, BULK_BATCH);
    const [products, there] = await Promise.all([productService.forBulk(run.orgId), thereOn(run.connectionId)]);
    const byId = new Map(products.map((p) => [p.id, p]));
    const outcomes: Item[] = [];
    const creates: BulkRunItemRow[] = [];
    const updates: BulkRunItemRow[] = [];
    for (const item of batch) {
      const product = byId.get(item.productId);
      if (!product) outcomes.push({ productId: item.productId, outcome: BULK_OUTCOME.REFUSED, reason: BULK_ITEM_REASON.GONE });
      else if (product.updatedAt.getTime() > item.productSeenAt.getTime()) outcomes.push({ productId: item.productId, outcome: BULK_OUTCOME.REFUSED, reason: BULK_ITEM_REASON.CHANGED });
      else if (item.action === BULK_RUN_ACTION.CREATE && there.has(item.productId)) outcomes.push({ productId: item.productId, outcome: BULK_OUTCOME.SKIPPED, reason: BULK_ITEM_REASON.ALREADY_THERE });
      else (item.action === BULK_RUN_ACTION.CREATE ? creates : updates).push(item);
    }
    const families = new Map(creates.flatMap((i) => { const f = byId.get(i.productId)?.familyId; return f ? [[i.productId, f] as const] : []; }));
    const { drafted, outcomes: draftOutcomes } = await draftCreates(run, channel, creates, families);
    outcomes.push(...draftOutcomes);
    if (drafted.length > 0) {
      const result = await listingPublishService.publishProducts(run.orgId, channel, drafted);
      outcomes.push(...result.sent.map((productId): Item => ({ productId, outcome: BULK_OUTCOME.QUEUED, reason: null })));
      outcomes.push(...result.skipped.map((s): Item => s.reason === BULK_SKIP_REASON.SEND_IN_PROGRESS
        ? { productId: s.productId, outcome: BULK_OUTCOME.SKIPPED, reason: BULK_ITEM_REASON.SENDING }
        : { productId: s.productId, outcome: BULK_OUTCOME.REFUSED, reason: BULK_ITEM_REASON.GONE }));
    }
    if (updates.length > 0) {
      const rows = new Map((await platformListingRepository.forProducts(run.connectionId, updates.map((u) => u.productId))).map((r) => [r.productId, r]));
      const asked = updates.flatMap((u) => {
        const row = rows.get(u.productId);
        if (!row || u.listingVersion === null) {
          outcomes.push({ productId: u.productId, outcome: BULK_OUTCOME.REFUSED, reason: BULK_ITEM_REASON.GONE });
          return [];
        }
        return [{ productId: u.productId, id: row.id, version: u.listingVersion, fields: (Array.isArray(u.fields) ? u.fields : []) as ListingField[] }];
      });
      const result = await listingPublishService.publish(run.orgId, channel, asked);
      const refusedBy = new Map(result.refused.map((r) => [r.id, r.reason]));
      for (const a of asked) {
        const reason = refusedBy.get(a.id);
        outcomes.push(
          reason === undefined ? { productId: a.productId, outcome: BULK_OUTCOME.QUEUED, reason: null }
          : reason === PUBLISH_REFUSAL.SENDING ? { productId: a.productId, outcome: BULK_OUTCOME.SKIPPED, reason: BULK_ITEM_REASON.SENDING }
          : reason === PUBLISH_REFUSAL.NOTHING ? { productId: a.productId, outcome: BULK_OUTCOME.SKIPPED, reason: BULK_ITEM_REASON.ALREADY_THERE }
          : { productId: a.productId, outcome: BULK_OUTCOME.REFUSED, reason: BULK_ITEM_REASON.CHANGED },
        );
      }
    }
    await bulkRunRepository.record(run.id, outcomes);
    if (batch.length === BULK_BATCH) await enqueue(prisma, bulkSendSpec, { runId: run.id, orgId: run.orgId });
    else await bulkRunRepository.finishIfDone(run.id);
    return { state: BULK_RUN_STATE.SENDING, taken: batch.length };
  },
};
