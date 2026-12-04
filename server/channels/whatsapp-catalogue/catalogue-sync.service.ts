import { randomUUID } from "node:crypto";
import { lockedAmong } from "@server/bidding/bidding-lock";
import { productService } from "@server/catalog/product.service";
import { loadPriceContext, resolveProductPrice } from "@server/promotions/price-context";
import { appUrl } from "@server/shared/app-url";
import { decryptSecret } from "@server/shared/crypto";
import { enqueue, enqueueLater } from "@server/shared/jobs/jobs.enqueue";
import { catalogueBeginSpec } from "@server/shared/jobs/whatsapp-handoff.job";
import { prisma } from "@server/shared/prisma";
import { channelConnectionRepository } from "../channel-connection.repository";
import { connectionPassesRepository } from "../channel-connection-passes.repository";
import { CONNECTION_ERROR, CONNECTION_STATE, SETTLE_STATE } from "../channel-connection.types";
import { socialPlan } from "../channel-plan";
import { connectionHealth } from "../connection-health.service";
import { connectionLaneRepository, LANE } from "../connection-lane.repository";
import { marketplacePhotoUrls } from "../listing-photos-out";
import { MetaError } from "../providers/meta/errors";
import { whatsappCatalogueApi, type CatalogueRequest, type WhatsAppCatalogueApi } from "../providers/meta/whatsapp-catalogue";
import { SOCIAL_ERROR } from "../social/types";
import { catalogueDirty } from "@server/shared/jobs/catalogue-dirty.job";
import { catalogueFullSpec, catalogueSyncSpec } from "./catalogue-sync.job";
import {
  CATALOGUE_BATCH_KIND,
  CATALOGUE_ITEM_STATE,
  CATALOGUE_OP,
  CATALOGUE_STATE,
  LISTING_ITEM,
  catalogueRepository,
  type CatalogueBatchKind,
  type PlannedItem,
} from "./catalogue.repository";
import { buildCatalogueItem, catalogueItemHash, type CatalogueProduct } from "./item";
import { DAY_SECONDS, FULL_AGAIN_AFTER_MS, untilNightSlot } from "./night-slot";

/**
 * The WhatsApp catalogue made, attached and kept a copy of the shop's live products (whatsapp-catalogue
 * D4, D6, D8): items built from the live read, sent only when their hash moved, in batches Meta answers
 * per item. One sync per number at a time, under its `catalogue` lane.
 */

/** Under Meta's 5,000 a call, with the headroom its rate formula advises (D4). */
export const BATCH_MAX = 3_000;
const PAGE = 500;
/** Formats Meta's catalogue fetches; our WebP goes as a JPEG rendition (listing-photos-out). */
const PHOTO_FORMATS = ["image/jpeg", "image/png"];
const LEASE_SECONDS = 15 * 60;
/** Polls of one batch before the job hands it to its next run; spaced 2, 4, 8… seconds, capped at 30. */
const POLLS = 12;
/** Meta's words reach the shop cut to 300 characters (Q8). */
const REASON_CHARS = 300;
/** Items Meta may hold for a product: anything but left out is taken off when the product goes. */
const MAY_BE_ON_META = new Set<string>([CATALOGUE_ITEM_STATE.SENT, CATALOGUE_ITEM_STATE.PENDING, CATALOGUE_ITEM_STATE.REFUSED]);
const REFUSED_AGAIN_SECONDS = 5 * 60;
const TEMPORARY = new Set<string>([SOCIAL_ERROR.UNAVAILABLE, SOCIAL_ERROR.RATE_LIMITED, SOCIAL_ERROR.UNCERTAIN]);

export type BeginOutcome = "queued" | "settling" | "gone" | "locked" | "needs_reconnect" | "failed";
export type SyncOutcome =
  | { kind: "synced"; sent: number; refused: number; leftOut: number; removed: number }
  | { kind: "busy" | "gone" | "locked" | "not_ready" | "needs_reconnect" };

const cut = (text: string) => Array.from(text).slice(0, REASON_CHARS).join("");
const absolute = (ref: string, origin: string) => (ref.startsWith("/") ? `${origin}${ref}` : ref);
const log = (step: string, id: string, error: unknown) =>
  console.error(JSON.stringify({ scope: "channels.catalogue", step, connection: id, error: error instanceof MetaError ? error.code : error instanceof Error ? error.name : "error" }));

class StillRunning extends Error {}
/** Another worker took the lane after our lease ran out: stop before writing over its batch. */
class LeaseLost extends Error {}

async function retried(run: () => Promise<SyncOutcome>): Promise<SyncOutcome> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof StillRunning || error instanceof LeaseLost) throw new MetaError(SOCIAL_ERROR.UNAVAILABLE, "wa.catalogue-batch-running");
    throw error;
  }
}

/** `tracked` false: an item on WhatsApp that is no product of ours, deleted with no row kept (D5). */
type Planned = PlannedItem & { request: CatalogueRequest; tracked: boolean };

/** At most one waiting sync per number a minute. */
async function requestSync(orgId: string, connectionId: string, afterSeconds: number): Promise<void> {
  await enqueueLater(prisma, catalogueSyncSpec, { orgId, connectionId }, { afterSeconds, onePerSeconds: 60, slot: connectionId });
}

export function whatsappCatalogueService(
  api: WhatsAppCatalogueApi = whatsappCatalogueApi(),
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  /** The number as it must be to act for it: connected, its token and ids held, the shop holding Social selling. */
  async function live(connectionId: string) {
    const row = await connectionPassesRepository.forSetup(connectionId);
    if (!row || row.state !== CONNECTION_STATE.CONNECTED || !row.accessToken || !row.externalBusinessId || !row.externalPhoneId) return null;
    return { id: row.id, orgId: row.orgId, businessId: row.externalBusinessId, phoneId: row.externalPhoneId, token: decryptSecret(row.accessToken) };
  }

  type Shop = NonNullable<Awaited<ReturnType<typeof live>>>;

  async function lost(id: string, now: Date): Promise<void> {
    const reason = CONNECTION_ERROR.REVOKED;
    await connectionHealth.lost(id, reason, now, (db) => channelConnectionRepository.markNeedsReconnect(id, reason, now, db));
  }

  /** Polls a batch Meta took until it finishes, then records each item's answer. */
  async function settle(token: string, catalogueId: string, batchId: string, handle: string, now: Date): Promise<number> {
    for (let attempt = 0; attempt < POLLS; attempt++) {
      const status = await api.status(token, catalogueId, handle);
      if (status.state === "failed") {
        // Its items stay Pending and go with the next sync.
        await catalogueRepository.abandon(batchId, now);
        return 0;
      }
      if (status.state === "finished") {
        await catalogueRepository.finish(batchId, new Map(status.refused.map((r) => [r.retailerId, cut(r.reason)])), now);
        return status.refused.length;
      }
      await sleep(Math.min(2_000 * 2 ** attempt, 30_000));
    }
    throw new StillRunning();
  }

  /** One page of live products as items, priced by the one resolver (ADR-0018) and stocked by the buy button's answer. */
  async function itemsFor(orgId: string, page: Awaited<ReturnType<typeof productService.liveForCatalogue>>, origin: string, now: Date) {
    const [context, held] = await Promise.all([loadPriceContext(), lockedAmong(page.map((p) => p.id), now)]);
    return await Promise.all(
      page.map(async (p) => {
        const media = p.media.map((m) => ({ ...m, ref: absolute(m.ref, origin) }));
        const product: CatalogueProduct = {
          id: p.id,
          slug: p.slug,
          name: p.name,
          description: p.description,
          brand: p.brand?.name ?? p.org.name,
          live: true,
          inStock: p.stockLocations.reduce((sum, s) => sum + s.quantity, 0) > 0 && !held.has(p.id),
          familyId: p.familyId,
          price: resolveProductPrice(p, context),
          photos: media.map((m) => ({ url: m.ref, asset: m.asset })),
        };
        const verdict = buildCatalogueItem(product, origin);
        if (verdict.kind === "left_out") return { productId: p.id, verdict };
        // Only now the addresses Meta fetches: a JPEG made once for a photo it would refuse (D4).
        const urls = await marketplacePhotoUrls(orgId, media, media.map((m) => m.ref), PHOTO_FORMATS);
        return { productId: p.id, verdict: buildCatalogueItem({ ...product, photos: urls.map((url) => ({ url, asset: null })) }, origin) };
      }),
    );
  }

  /** What the live read says each item should be, against what we last put in WhatsApp. */
  async function plan(shop: { id: string; orgId: string }, now: Date, renew: () => Promise<void>, full: boolean) {
    const origin = appUrl();
    const planned: Planned[] = [];
    const leftOut: Array<{ productId: string; reason: string }> = [];
    const seen = new Set<string>();
    const productIds = new Set<string>();
    let afterId: string | null = null;
    for (;;) {
      await renew();
      const page = await productService.liveForCatalogue(shop.orgId, afterId, PAGE);
      if (page.length === 0) break;
      afterId = page[page.length - 1].id;
      const had = new Map((await catalogueRepository.itemsOf(shop.id, page.map((p) => p.id))).map((row) => [row.productId, row]));
      for (const { productId, verdict } of await itemsFor(shop.orgId, page, origin, now)) {
        seen.add(productId);
        const row = had.get(productId);
        // An item the shop settled onto this product keeps its WhatsApp id, so old chats' links open (import R4).
        const retailerId = row?.retailerId ?? productId;
        productIds.add(retailerId);
        if (verdict.kind === "item") {
          const hash = catalogueItemHash(verdict.item);
          // The nightly pass resends every item, so a field edited in the Business app is put back (Q4).
          if (!full && row?.state === CATALOGUE_ITEM_STATE.SENT && row.contentHash === hash) continue;
          planned.push({ productId, retailerId, op: CATALOGUE_OP.UPSERT, contentHash: hash, leftOut: null, request: { method: "UPDATE", data: { ...verdict.item, id: retailerId } }, tracked: true });
        } else if (row && MAY_BE_ON_META.has(row.state)) {
          planned.push({ productId, retailerId, op: CATALOGUE_OP.DELETE, contentHash: null, leftOut: verdict.reason, request: { method: "DELETE", data: { id: retailerId } }, tracked: true });
        } else if (row?.state !== CATALOGUE_ITEM_STATE.LEFT_OUT || row.reasonCode !== verdict.reason) {
          leftOut.push({ productId, reason: verdict.reason });
        }
      }
      if (page.length < PAGE) break;
    }
    // Archived, or the shop withdrawn: off WhatsApp (spec R3).
    const gone = await catalogueRepository.itemsNotIn(shop.id, seen);
    // An original recorded to take off but unsettled again, or whose id a product of ours now holds, stays (import Q17).
    const unsettled = new Set(await catalogueRepository.unsettledIds(shop.id));
    const spared = gone.filter((r) => r.productId.startsWith(LISTING_ITEM) && (unsettled.has(r.retailerId) || productIds.has(r.retailerId)));
    // One a read since found gone from WhatsApp is forgotten, not asked to delete again (import Q19).
    const spare = new Set([...spared.map((r) => r.productId), ...(await catalogueRepository.goneOriginals(shop.id, gone.map((r) => r.productId)))]);
    for (const row of gone.filter((r) => MAY_BE_ON_META.has(r.state) && !spare.has(r.productId))) {
      planned.push({ productId: row.productId, retailerId: row.retailerId, op: CATALOGUE_OP.DELETE, contentHash: null, leftOut: null, request: { method: "DELETE", data: { id: row.retailerId } }, tracked: true });
    }
    return { planned, leftOut, forget: [...gone.filter((r) => r.state === CATALOGUE_ITEM_STATE.LEFT_OUT).map((r) => r.productId), ...spare] };
  }

  async function sync(connectionId: string, kind: CatalogueBatchKind, now: Date): Promise<SyncOutcome> {
    const shop = await live(connectionId);
    if (!shop) return { kind: "gone" };
    if (!(await socialPlan.can(shop.orgId))) return { kind: "locked" };
    const catalogue = await catalogueRepository.catalogueOf(shop.id);
    if (!catalogue || catalogue.state !== CATALOGUE_STATE.LIVE || catalogue.phoneId !== shop.phoneId) return { kind: "not_ready" };
    const holder = randomUUID();
    if (!(await connectionLaneRepository.claim(shop.id, LANE.CATALOGUE, holder, LEASE_SECONDS))) return { kind: "busy" };
    const renew = async () => {
      if (!(await connectionLaneRepository.claim(shop.id, LANE.CATALOGUE, holder, LEASE_SECONDS))) throw new LeaseLost();
    };
    try {
      await catalogueRepository.closeUnsent(shop.id, now);
      // A batch a lost job left with Meta is answered before anything new is planned on top of it.
      for (const open of await catalogueRepository.polling(shop.id)) {
        if (open.metaHandle) await settle(shop.token, catalogue.catalogueId, open.id, open.metaHandle, now);
      }
      const full = kind === CATALOGUE_BATCH_KIND.FULL;
      const { planned, leftOut, forget } = await plan(shop, now, renew, full);
      if (full) {
        // Anything WhatsApp holds that this pass does not send is not one of the shop's live items (Q4, spec A4),
        // save an item the shop has yet to settle; one settled since Done goes here (import Q16).
        const ours = new Set([...planned.map((p) => p.retailerId), ...(await catalogueRepository.unsettledIds(shop.id))]);
        for (const retailerId of new Set(await api.retailerIds(shop.token, catalogue.catalogueId))) {
          if (ours.has(retailerId)) continue;
          planned.push({ productId: retailerId, retailerId, op: CATALOGUE_OP.DELETE, contentHash: null, leftOut: null, request: { method: "DELETE", data: { id: retailerId } }, tracked: false });
        }
      }
      await catalogueRepository.markLeftOut(shop.id, leftOut);
      await catalogueRepository.forget(shop.id, forget);
      let refused = 0;
      for (let start = 0; start < planned.length; start += BATCH_MAX) {
        const chunk = planned.slice(start, start + BATCH_MAX);
        await renew();
        const tracked = chunk.filter((p) => p.tracked);
        const batchId = await catalogueRepository.openBatch(shop.id, kind, tracked, chunk.length - tracked.length);
        let handle: string;
        try {
          handle = await api.send(shop.token, catalogue.catalogueId, chunk.map((p) => p.request));
        } catch (error) {
          // Nothing was taken: the items stay Pending and go with the next sync.
          await catalogueRepository.abandon(batchId, now);
          throw error;
        }
        await catalogueRepository.sentToMeta(batchId, handle);
        refused += await settle(shop.token, catalogue.catalogueId, batchId, handle, now);
      }
      const removed = planned.filter((p) => p.op === CATALOGUE_OP.DELETE).length;
      await catalogueRepository.synced(shop.id, now);
      return { kind: "synced", sent: planned.length - removed - refused, refused, leftOut: leftOut.length, removed };
    } catch (error) {
      if (error instanceof MetaError && error.code === SOCIAL_ERROR.AUTH) {
        await lost(shop.id, now);
        return { kind: "needs_reconnect" };
      }
      throw error;
    } finally {
      await connectionLaneRepository.release(shop.id, LANE.CATALOGUE, holder);
    }
  }

  /** One holder of the number's catalogue lane, so two callers never make two catalogues side by side. */
  async function underLane<T>(id: string, run: () => Promise<T>): Promise<T> {
    const holder = randomUUID();
    if (!(await connectionLaneRepository.claim(id, LANE.CATALOGUE, holder, LEASE_SECONDS))) throw new MetaError(SOCIAL_ERROR.UNAVAILABLE, "wa.catalogue-busy");
    try {
      return await run();
    } finally {
      await connectionLaneRepository.release(id, LANE.CATALOGUE, holder);
    }
  }

  /** The account's attached catalogue, or ours made and attached, kept live. */
  async function adopt(shop: Shop, attached: string | undefined): Promise<void> {
    const catalogueId = attached ?? (await api.ensureOurs(shop.token, shop.businessId));
    if (!attached) await api.attach(shop.token, shop.businessId, catalogueId);
    await catalogueRepository.keep(shop.id, { catalogueId, phoneId: shop.phoneId, state: CATALOGUE_STATE.LIVE });
  }

  /**
   * Done's hand-over: the shop's settled items recorded under their own WhatsApp ids, the catalogue live
   * and switched on, then one REPLACE sync puts our products in and takes the left-off items out together.
   * A retry after the hand-over only syncs.
   */
  async function handOver(connectionId: string, now: Date, skipped: boolean): Promise<SyncOutcome> {
    const shop = await live(connectionId);
    if (!shop) return { kind: "gone" };
    if (!(await socialPlan.can(shop.orgId))) return { kind: "locked" };
    const kept = await catalogueRepository.catalogueOf(shop.id);
    const begun = kept?.phoneId === shop.phoneId;
    // Begin, queued with the connect, has not run yet: the queue asks again. Skip needs no count, the very
    // read begin may have been refused, so it keeps the catalogue itself (import Q15).
    if (!begun && !skipped) throw new MetaError(SOCIAL_ERROR.UNAVAILABLE, "wa.catalogue-not-begun");
    if (!begun || kept.state === CATALOGUE_STATE.SETTLING) {
      try {
        if (!begun) await underLane(shop.id, async () => adopt(shop, (await api.attached(shop.token, shop.businessId))[0]));
        await api.turnOn(shop.token, shop.phoneId);
      } catch (error) {
        if (error instanceof MetaError && error.code === SOCIAL_ERROR.AUTH) {
          await lost(shop.id, now);
          return { kind: "needs_reconnect" };
        }
        throw error;
      }
      if (begun) await catalogueRepository.handOver(shop.id);
    }
    const outcome = await retried(() => sync(connectionId, CATALOGUE_BATCH_KIND.REPLACE, now));
    if (outcome.kind === "busy") throw new MetaError(SOCIAL_ERROR.UNAVAILABLE, "wa.catalogue-busy");
    if (outcome.kind === "synced") {
      await channelConnectionRepository.moveSettle(shop.id, SETTLE_STATE.PUSHING, SETTLE_STATE.DONE);
      // ux "4 will be tried again in a few minutes": a refused item goes with the next sync.
      if (outcome.refused > 0) await requestSync(shop.orgId, shop.id, REFUSED_AGAIN_SECONDS);
    }
    return outcome;
  }

  return {
    /**
     * `channels.catalogue-begin` (D6, Q5): the catalogue the shop's account already has, or ours made
     * and attached; catalogue and cart switched on; then everything sent. A catalogue that already
     * holds the shop's own items waits for whatsapp-catalogue-import to settle it (Q16).
     */
    async begin(connectionId: string, now = new Date()): Promise<BeginOutcome> {
      const shop = await live(connectionId);
      if (!shop) return "gone";
      if (!(await socialPlan.can(shop.orgId))) return "locked";
      try {
        // Under the lane, so a second begin (the daily ask) cannot make a second catalogue beside this one.
        const settling = await underLane(shop.id, async () => {
          const kept = await catalogueRepository.catalogueOf(shop.id);
          if (kept?.phoneId === shop.phoneId && kept.state === CATALOGUE_STATE.SETTLING) return true;
          if (kept?.phoneId !== shop.phoneId) {
            const [attached] = await api.attached(shop.token, shop.businessId);
            if (attached && (await api.itemCount(shop.token, attached)) > 0) {
              await catalogueRepository.keep(shop.id, { catalogueId: attached, phoneId: shop.phoneId, state: CATALOGUE_STATE.SETTLING });
              return true;
            }
            await adopt(shop, attached);
          }
          await api.turnOn(shop.token, shop.phoneId);
          return false;
        });
        if (settling) return "settling";
      } catch (error) {
        if (error instanceof MetaError && error.code === SOCIAL_ERROR.AUTH) {
          await lost(shop.id, now);
          return "needs_reconnect";
        }
        if (error instanceof MetaError && TEMPORARY.has(error.code)) throw error;
        // Refused for good: the daily ask begins it again (askMissing), so nothing is half kept.
        log("begin", shop.id, error);
        return "failed";
      }
      await requestSync(shop.orgId, shop.id, 0);
      return "queued";
    },

    /**
     * `channels.catalogue-sync`. A sync already running for the number asks for one more a minute
     * later, so a change it may have read past is never lost; a batch still with Meta is polled on the next try.
     */
    async sync(connectionId: string, now = new Date()): Promise<SyncOutcome> {
      const outcome = await retried(() => sync(connectionId, CATALOGUE_BATCH_KIND.SYNC, now));
      if (outcome.kind === "busy") {
        const row = await connectionPassesRepository.forSetup(connectionId);
        if (row) await requestSync(row.orgId, connectionId, 60);
      }
      return outcome;
    },

    /**
     * `channels.catalogue-replace`, whatsapp-catalogue-import's Done (import D4, Q2). Ended without a sync (plan
     * lapsed, number lost): the settle reopens, so Done can be tapped again rather than read "Updating" for ever;
     * a Skip's reopens unreadable, where Skip was (import D6). So does a throw on the queue's last try (import Q14).
     */
    async handOver(connectionId: string, now = new Date(), skipped = false, lastTry = false): Promise<SyncOutcome> {
      const reopen = () => channelConnectionRepository.moveSettle(connectionId, SETTLE_STATE.PUSHING, skipped ? SETTLE_STATE.UNREADABLE : SETTLE_STATE.OPEN);
      let outcome: SyncOutcome;
      try {
        outcome = await handOver(connectionId, now, skipped);
      } catch (error) {
        if (lastTry) await reopen();
        throw error;
      }
      if (outcome.kind !== "synced") await reopen();
      return outcome;
    },

    requestSync,

    /**
     * `channels.catalogue-full` (D5): every item sent again and anything else on WhatsApp deleted.
     * A sync holding the lane throws, so the queue tries again a minute on.
     */
    async full(connectionId: string, now = new Date()): Promise<SyncOutcome> {
      // A second job for the same night (two daily passes a UTC day apart) finds tonight's done.
      if (await catalogueRepository.fullSince(connectionId, new Date(now.getTime() - FULL_AGAIN_AFTER_MS))) return { kind: "synced", sent: 0, refused: 0, leftOut: 0, removed: 0 };
      let outcome: SyncOutcome;
      try {
        outcome = await sync(connectionId, CATALOGUE_BATCH_KIND.FULL, now);
      } catch (error) {
        if (error instanceof StillRunning || error instanceof LeaseLost) throw new MetaError(SOCIAL_ERROR.UNAVAILABLE, "wa.catalogue-batch-running");
        throw error;
      }
      if (outcome.kind === "busy") throw new MetaError(SOCIAL_ERROR.UNAVAILABLE, "wa.catalogue-busy");
      return outcome;
    },

    /**
     * `social.catalogue-dirty` (D3): a sync for each live catalogue of the shop, or of every shop.
     * Queued plainly, not in a slot: the dirty job is already one per window, and a sync already
     * running answers busy and asks again.
     */
    async dirty(orgId: string | null): Promise<number> {
      const rows = await catalogueRepository.liveIn(orgId);
      for (const row of rows) await enqueue(prisma, catalogueSyncSpec, { orgId: row.orgId, connectionId: row.connectionId });
      return rows.length;
    },

    /** A stock change marks the catalogues of the shops whose products moved (D3). */
    async stockMoved(productIds: readonly string[]): Promise<void> {
      await catalogueDirty(prisma, await productService.orgsOf(productIds));
    },

    /** The daily pass queues each live catalogue's nightly full pass at its own slot, once a day (D5, Q19). */
    async scheduleFull(now = new Date()): Promise<number> {
      const rows = await catalogueRepository.liveIn(null);
      for (const row of rows) {
        const afterSeconds = untilNightSlot(row.connectionId, now);
        // Keyed by the night it runs, so a daily pass on either side of midnight UTC never skips a night.
        const night = new Date(now.getTime() + afterSeconds * 1_000).toISOString().slice(0, 10);
        await enqueueLater(prisma, catalogueFullSpec, { orgId: row.orgId, connectionId: row.connectionId }, {
          afterSeconds,
          onePerSeconds: DAY_SECONDS,
          slot: `${row.connectionId}:${night}`,
        });
      }
      return rows.length;
    },

    /** The daily pass's backstop (connect-whatsapp Q31): a connected number with no catalogue is asked to begin. */
    async askMissing(rows: ReadonlyArray<{ id: string; orgId: string }>): Promise<number> {
      const missing = new Set(await catalogueRepository.withoutCatalogue(rows.map((r) => r.id)));
      const asks = rows.filter((r) => missing.has(r.id));
      for (const row of asks) await enqueue(prisma, catalogueBeginSpec, { orgId: row.orgId, connectionId: row.id });
      return asks.length;
    },
  };
}

export const whatsappCatalogue = whatsappCatalogueService();
