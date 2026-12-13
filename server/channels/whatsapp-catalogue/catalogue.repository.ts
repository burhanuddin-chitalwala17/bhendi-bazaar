import type { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";
import { CONNECTION_STATE } from "../channel-connection.types";
import { SHOWN_LEFT_OUT } from "./catalogue-view.types";

/**
 * The one writer of `WhatsAppCatalogue`, `CatalogueItem` and `CatalogueBatch` (Invariant 5): the
 * catalogue a number keeps and what we last put in it (whatsapp-catalogue D2, D4, D6).
 */

export const CATALOGUE_STATE = { SETTLING: "SETTLING", LIVE: "LIVE" } as const;
export type CatalogueState = (typeof CATALOGUE_STATE)[keyof typeof CATALOGUE_STATE];

export const CATALOGUE_ITEM_STATE = { SENT: "SENT", PENDING: "PENDING", REFUSED: "REFUSED", LEFT_OUT: "LEFT_OUT" } as const;
export type CatalogueItemState = (typeof CATALOGUE_ITEM_STATE)[keyof typeof CATALOGUE_ITEM_STATE];

/** The item a settled WhatsApp original is recorded as until it is taken off (import Q9, Q17). */
export const LISTING_ITEM = "listing:";

export const CATALOGUE_OP = { UPSERT: "UPSERT", DELETE: "DELETE" } as const;
export type CatalogueOp = (typeof CATALOGUE_OP)[keyof typeof CATALOGUE_OP];

export const CATALOGUE_BATCH_KIND = { REPLACE: "REPLACE", SYNC: "SYNC", FULL: "FULL" } as const;
export type CatalogueBatchKind = (typeof CATALOGUE_BATCH_KIND)[keyof typeof CATALOGUE_BATCH_KIND];

export const CATALOGUE_BATCH_STATE = { SENDING: "SENDING", POLLING: "POLLING", DONE: "DONE" } as const;

export interface ItemRow {
  productId: string;
  /** Our product id, or the shop's own WhatsApp id for an item it settled onto a product (import R4). */
  retailerId: string;
  state: string;
  contentHash: string | null;
  reasonCode: string | null;
}

/** What one batch asks of one item; `leftOut` is set on a delete that keeps the product off WhatsApp. */
export interface PlannedItem {
  productId: string;
  retailerId: string;
  op: CatalogueOp;
  contentHash: string | null;
  leftOut: string | null;
}

/** Sent, or an update on its way to an item Meta took before; an unsettled listing is none (whatsapp-sending Q32). */
const onWhatsAppWhere = (connectionId: string) => ({
  connectionId,
  NOT: { productId: { startsWith: LISTING_ITEM } },
  OR: [{ state: CATALOGUE_ITEM_STATE.SENT }, { state: CATALOGUE_ITEM_STATE.PENDING, op: CATALOGUE_OP.UPSERT, lastSentAt: { not: null } }],
});

export const catalogueRepository = {
  async catalogueOf(connectionId: string) {
    return await prisma.whatsAppCatalogue.findUnique({ where: { connectionId } });
  },

  /**
   * A different number or catalogue on the same connection starts again (Q10): what we sent to the old
   * one says nothing of the new, so its items and open batches go in the same transaction.
   */
  async keep(connectionId: string, input: { catalogueId: string; phoneId: string; state: CatalogueState }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const had = await tx.whatsAppCatalogue.findUnique({ where: { connectionId }, select: { catalogueId: true, phoneId: true } });
      if (had && (had.catalogueId !== input.catalogueId || had.phoneId !== input.phoneId)) {
        await tx.catalogueItem.deleteMany({ where: { connectionId } });
        await tx.catalogueBatch.updateMany({ where: { connectionId, state: { not: CATALOGUE_BATCH_STATE.DONE } }, data: { state: CATALOGUE_BATCH_STATE.DONE } });
      }
      await tx.whatsAppCatalogue.upsert({ where: { connectionId }, create: { connectionId, ...input }, update: input });
    });
  },

  /** A batch a crash left before Meta was asked: its items are Pending and go with this sync. */
  async closeUnsent(connectionId: string, now: Date): Promise<void> {
    await prisma.catalogueBatch.updateMany({ where: { connectionId, state: CATALOGUE_BATCH_STATE.SENDING }, data: { state: CATALOGUE_BATCH_STATE.DONE, finishedAt: now } });
  },

  /**
   * The live catalogues of connected numbers, the shop's or (null) every shop's: what a change marks
   * out of step (D3) and what the nightly pass walks (D5). One indexed read.
   */
  async liveIn(orgId: string | null): Promise<Array<{ connectionId: string; orgId: string }>> {
    const rows = await prisma.whatsAppCatalogue.findMany({
      where: { state: CATALOGUE_STATE.LIVE, connection: { state: CONNECTION_STATE.CONNECTED, ...(orgId ? { orgId } : {}) } },
      select: { connectionId: true, connection: { select: { orgId: true } } },
    });
    return rows.map((row) => ({ connectionId: row.connectionId, orgId: row.connection.orgId }));
  },

  /** Whether a nightly pass finished for the connection since `since` (D5). */
  async fullSince(connectionId: string, since: Date): Promise<boolean> {
    const row = await prisma.catalogueBatch.findFirst({
      where: { connectionId, kind: CATALOGUE_BATCH_KIND.FULL, state: CATALOGUE_BATCH_STATE.DONE, finishedAt: { gte: since } },
      select: { id: true },
    });
    return row !== null;
  },

  /** Which of these connections have no catalogue yet, for the daily ask (connect-whatsapp Q31). */
  async withoutCatalogue(connectionIds: readonly string[]): Promise<string[]> {
    if (connectionIds.length === 0) return [];
    const have = await prisma.whatsAppCatalogue.findMany({ where: { connectionId: { in: [...connectionIds] } }, select: { connectionId: true } });
    const kept = new Set(have.map((row) => row.connectionId));
    return connectionIds.filter((id) => !kept.has(id));
  },

  async itemsOf(connectionId: string, productIds: readonly string[]): Promise<ItemRow[]> {
    return await prisma.catalogueItem.findMany({
      where: { connectionId, productId: { in: [...productIds] } },
      select: { productId: true, retailerId: true, state: true, contentHash: true, reasonCode: true },
    });
  },

  /** Our product behind each retailer id a buyer's cart names (inbox-whatsapp D4); an unsettled listing is none. */
  async productsFor(connectionId: string, retailerIds: readonly string[]): Promise<Map<string, string>> {
    if (retailerIds.length === 0) return new Map();
    const rows = await prisma.catalogueItem.findMany({
      where: { connectionId, retailerId: { in: [...retailerIds] }, NOT: { productId: { startsWith: LISTING_ITEM } } },
      select: { productId: true, retailerId: true },
    });
    return new Map(rows.map((row) => [row.retailerId, row.productId]));
  },

  /**
   * Items a buyer can open in a message now (whatsapp-sending Q32): Sent, or an update on its way to one Meta took
   * before. `productIds` null is the newest `take`, for a picker; an unsettled listing is none.
   */
  async onWhatsApp(connectionId: string, productIds: readonly string[] | null, take: number): Promise<Array<{ productId: string; retailerId: string }>> {
    return await prisma.catalogueItem.findMany({
      where: { ...onWhatsAppWhere(connectionId), ...(productIds ? { productId: { in: [...productIds] } } : {}) },
      select: { productId: true, retailerId: true },
      orderBy: [{ updatedAt: "desc" }, { productId: "asc" }],
      take,
    });
  },

  /** Every product a buyer can open in a message now, for a search the catalogue side narrows (whatsapp-campaigns Q24). */
  async productIdsOnWhatsApp(connectionId: string): Promise<string[]> {
    return (await prisma.catalogueItem.findMany({ where: onWhatsAppWhere(connectionId), select: { productId: true } })).map((r) => r.productId);
  },

  /** Every item's state and why it is left out, for the bulk page's groups (bulk-publish D4). */
  async states(connectionId: string) {
    return await prisma.catalogueItem.findMany({ where: { connectionId }, select: { productId: true, state: true, op: true, reasonCode: true } });
  },

  /** Every item row whose product the sync did not see live, so it can be taken off WhatsApp. */
  async itemsNotIn(connectionId: string, liveProductIds: ReadonlySet<string>): Promise<ItemRow[]> {
    const rows = await prisma.catalogueItem.findMany({
      where: { connectionId },
      select: { productId: true, retailerId: true, state: true, contentHash: true, reasonCode: true },
    });
    return rows.filter((row) => !liveProductIds.has(row.productId));
  },

  /** Left out without a call to Meta: never on WhatsApp, or already taken off. */
  async markLeftOut(connectionId: string, items: ReadonlyArray<{ productId: string; reason: string }>): Promise<void> {
    if (items.length === 0) return;
    await prisma.$transaction(
      items.map(({ productId, reason }) =>
        prisma.catalogueItem.upsert({
          where: { connectionId_productId: { connectionId, productId } },
          create: { connectionId, productId, retailerId: productId, state: CATALOGUE_ITEM_STATE.LEFT_OUT, reasonCode: reason },
          update: { state: CATALOGUE_ITEM_STATE.LEFT_OUT, reasonCode: reason, contentHash: null, op: null, batchId: null, metaReason: null },
        }),
      ),
    );
  },

  async forget(connectionId: string, productIds: readonly string[]): Promise<void> {
    if (productIds.length === 0) return;
    await prisma.catalogueItem.deleteMany({ where: { connectionId, productId: { in: [...productIds] } } });
  },

  /** The batch and its items Pending in one transaction, before Meta is asked: a crash leaves them to send again. */
  async openBatch(connectionId: string, kind: CatalogueBatchKind, items: readonly PlannedItem[], untracked = 0): Promise<string> {
    return await prisma.$transaction(async (tx) => {
      const batch = await tx.catalogueBatch.create({
        data: { connectionId, kind, state: CATALOGUE_BATCH_STATE.SENDING, itemCount: items.length + untracked },
        select: { id: true },
      });
      // One statement for up to 3,000 rows: a row each would outlast the transaction's timeout.
      await tx.$executeRaw`
        INSERT INTO "CatalogueItem" ("id", "connectionId", "productId", "retailerId", "state", "op", "batchId", "contentHash", "reasonCode", "updatedAt")
        SELECT gen_random_uuid()::text, ${connectionId}, p, i, ${CATALOGUE_ITEM_STATE.PENDING}, o, ${batch.id}, h, r, timezone('UTC', now())
        FROM unnest(${items.map((i) => i.productId)}::text[], ${items.map((i) => i.retailerId)}::text[], ${items.map((i) => i.op)}::text[], ${items.map((i) => i.contentHash)}::text[], ${items.map((i) => i.leftOut)}::text[]) AS t(p, i, o, h, r)
        ON CONFLICT ("connectionId", "productId") DO UPDATE SET
          "state" = EXCLUDED."state", "op" = EXCLUDED."op", "batchId" = EXCLUDED."batchId",
          "contentHash" = EXCLUDED."contentHash", "reasonCode" = EXCLUDED."reasonCode", "metaReason" = NULL, "updatedAt" = timezone('UTC', now())`;
      return batch.id;
    });
  },

  /** The shop's own WhatsApp ids not settled yet: they stay on WhatsApp as they are until settled (import ux "Refused", Q16). */
  async unsettledIds(connectionId: string): Promise<string[]> {
    const rows = await prisma.channelListing.findMany({ where: { connectionId, goneAt: null, productId: null, leftOffAt: null }, select: { sku: true } });
    return rows.map((r) => r.sku);
  },

  /** Of these `listing:<id>` records, those whose listing a finished read no longer saw: already off WhatsApp (import Q19). */
  async goneOriginals(connectionId: string, productIds: readonly string[]): Promise<string[]> {
    const ids = productIds.filter((p) => p.startsWith(LISTING_ITEM)).map((p) => p.slice(LISTING_ITEM.length));
    if (ids.length === 0) return [];
    const rows = await prisma.channelListing.findMany({ where: { connectionId, id: { in: ids }, goneAt: { not: null } }, select: { id: true } });
    return rows.map((r) => `${LISTING_ITEM}${r.id}`);
  },

  /**
   * Done's hand-over (import D4), once, in one transaction: the catalogue live, then the settled items the last
   * read still saw recorded as on WhatsApp: a matched one under its own id as its product, a left-off one as
   * `listing:<id>`, so the next sync updates or takes them off. Read after the catalogue row is taken, so a
   * Leave off racing it is recorded here or by `recordOriginals`, never by neither (import Q17).
   */
  async handOver(connectionId: string): Promise<boolean> {
    return await prisma.$transaction(async (tx) => {
      const moved = await tx.whatsAppCatalogue.updateMany({ where: { connectionId, state: CATALOGUE_STATE.SETTLING }, data: { state: CATALOGUE_STATE.LIVE } });
      if (moved.count === 0) return false;
      const settled = await tx.channelListing.findMany({
        where: { connectionId, goneAt: null, OR: [{ productId: { not: null } }, { leftOffAt: { not: null } }] },
        select: { id: true, sku: true, productId: true },
        orderBy: [{ linkedAt: "asc" }, { id: "asc" }],
      });
      // Earliest link first: skipDuplicates keeps one item per product (one listing per product and connection).
      await tx.catalogueItem.createMany({
        data: settled.map((l) => ({ connectionId, productId: l.productId ?? `${LISTING_ITEM}${l.id}`, retailerId: l.sku, state: CATALOGUE_ITEM_STATE.SENT })),
        skipDuplicates: true,
      });
      return true;
    });
  },

  /**
   * Settled after Done (import Q17): each WhatsApp original recorded as on WhatsApp under `listing:<id>`, as Done
   * records its left-off ones, so the next sync takes it off. Only into a live catalogue (before, Done's own batch
   * does it), never an id an item of ours already uses. Answers how many were recorded.
   */
  async recordOriginals(tx: Prisma.TransactionClient, listingIds: readonly string[]): Promise<number> {
    if (listingIds.length === 0) return 0;
    // Waits for a hand-over holding the catalogue row, so this reads it LIVE after, or the hand-over reads this listing.
    await tx.$queryRaw`SELECT 1 FROM "WhatsAppCatalogue" WHERE "connectionId" IN (SELECT "connectionId" FROM "ChannelListing" WHERE "id" = ANY(${[...listingIds]}::text[])) FOR SHARE`;
    return await tx.$executeRaw`
      INSERT INTO "CatalogueItem" ("id", "connectionId", "productId", "retailerId", "state", "updatedAt")
      SELECT gen_random_uuid()::text, l."connectionId", ${LISTING_ITEM}::text || l."id", l."sku", ${CATALOGUE_ITEM_STATE.SENT}, timezone('UTC', now())
      FROM "ChannelListing" l
      JOIN "WhatsAppCatalogue" c ON c."connectionId" = l."connectionId" AND c."state" = ${CATALOGUE_STATE.LIVE}
      WHERE l."id" = ANY(${[...listingIds]}::text[]) AND l."goneAt" IS NULL
        AND (l."productId" IS NOT NULL OR l."leftOffAt" IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM "CatalogueItem" i WHERE i."connectionId" = l."connectionId" AND i."retailerId" = l."sku")
      ON CONFLICT ("connectionId", "productId") DO NOTHING`;
  },

  /** Unsettled again before its sync (Bring back, Unlink): the original stays, unless a batch already carries it (import Q17). */
  async keepOriginal(tx: Prisma.TransactionClient, listingId: string): Promise<void> {
    await tx.catalogueItem.deleteMany({ where: { productId: `${LISTING_ITEM}${listingId}`, batchId: null } });
  },

  /** What the Listings page says after Done: items WhatsApp took and items it refused (import ux "Retryable error"). */
  async outcome(connectionId: string): Promise<{ sent: number; refused: number }> {
    const rows = await prisma.catalogueItem.groupBy({ by: ["state"], where: { connectionId, state: { in: [CATALOGUE_ITEM_STATE.SENT, CATALOGUE_ITEM_STATE.REFUSED] } }, _count: true });
    const of = (state: string) => rows.find((r) => r.state === state)?._count ?? 0;
    return { sent: of(CATALOGUE_ITEM_STATE.SENT), refused: of(CATALOGUE_ITEM_STATE.REFUSED) };
  },

  /**
   * The card's counts (D7): items by state, left out by why, and the latest batch. The latest is
   * failed when it ended with items it carried still Pending (`abandon`).
   */
  async summary(connectionId: string) {
    const [byState, byReason, latest, finished, catalogue] = await Promise.all([
      prisma.catalogueItem.groupBy({ by: ["state"], where: { connectionId }, _count: true }),
      prisma.catalogueItem.groupBy({ by: ["reasonCode"], where: { connectionId, state: CATALOGUE_ITEM_STATE.LEFT_OUT }, _count: true }),
      prisma.catalogueBatch.findFirst({ where: { connectionId }, orderBy: { createdAt: "desc" }, select: { id: true, state: true } }),
      prisma.catalogueBatch.findFirst({ where: { connectionId, finishedAt: { not: null } }, orderBy: { finishedAt: "desc" }, select: { finishedAt: true } }),
      prisma.whatsAppCatalogue.findUnique({ where: { connectionId }, select: { syncedAt: true } }),
    ]);
    const lastFailed =
      latest?.state === CATALOGUE_BATCH_STATE.DONE &&
      (await prisma.catalogueItem.count({ where: { batchId: latest.id, state: CATALOGUE_ITEM_STATE.PENDING } })) > 0;
    const of = (state: string) => byState.find((r) => r.state === state)?._count ?? 0;
    return {
      sent: of(CATALOGUE_ITEM_STATE.SENT),
      pending: of(CATALOGUE_ITEM_STATE.PENDING),
      refused: of(CATALOGUE_ITEM_STATE.REFUSED),
      leftOutBy: Object.fromEntries(byReason.filter((r) => r.reasonCode).map((r) => [r.reasonCode as string, r._count])),
      lastFinishedAt: [finished?.finishedAt, catalogue?.syncedAt].reduce<Date | null>((a, b) => (b && (!a || b > a) ? b : a), null),
      lastFailed,
    };
  },

  /** The details view's rows (R10): refused with Meta's reason, and left out for each shown reason, up to `take` each. */
  async detailRows(connectionId: string, take: number) {
    const [refused, ...byReason] = await Promise.all([
      prisma.catalogueItem.findMany({ where: { connectionId, state: CATALOGUE_ITEM_STATE.REFUSED }, select: { productId: true, metaReason: true }, orderBy: { updatedAt: "desc" }, take }),
      ...SHOWN_LEFT_OUT.map((reasonCode) =>
        prisma.catalogueItem.findMany({ where: { connectionId, state: CATALOGUE_ITEM_STATE.LEFT_OUT, reasonCode }, select: { productId: true, reasonCode: true }, orderBy: { updatedAt: "desc" }, take }),
      ),
    ]);
    return { refused, leftOut: byReason.flat() };
  },

  /** A sync ran to its end, whatever it sent (Q20). */
  async synced(connectionId: string, now: Date): Promise<void> {
    await prisma.whatsAppCatalogue.updateMany({ where: { connectionId }, data: { syncedAt: now } });
  },

  async sentToMeta(batchId: string, handle: string): Promise<void> {
    await prisma.catalogueBatch.update({ where: { id: batchId }, data: { state: CATALOGUE_BATCH_STATE.POLLING, metaHandle: handle } });
  },

  /** A batch Meta was asked for and has not finished: the next sync polls it before anything else. */
  async polling(connectionId: string) {
    return await prisma.catalogueBatch.findMany({
      where: { connectionId, state: CATALOGUE_BATCH_STATE.POLLING },
      select: { id: true, metaHandle: true },
      orderBy: { createdAt: "asc" },
    });
  },

  /**
   * Meta's answer, in one transaction: a refused item keeps Meta's reason; an upsert that went is
   * Sent; a delete that went is left out, or forgotten when its product is gone.
   */
  async finish(batchId: string, refused: ReadonlyMap<string, string>, now: Date): Promise<void> {
    const refusedIds = [...refused.keys()];
    const going = { batchId, retailerId: { notIn: refusedIds } };
    const settled = { op: null, batchId: null };
    await prisma.$transaction(async (tx) => {
      for (const [retailerId, reason] of refused) {
        await tx.catalogueItem.updateMany({ where: { batchId, retailerId }, data: { state: CATALOGUE_ITEM_STATE.REFUSED, metaReason: reason, ...settled } });
      }
      await tx.catalogueItem.updateMany({ where: { ...going, op: CATALOGUE_OP.UPSERT }, data: { state: CATALOGUE_ITEM_STATE.SENT, lastSentAt: now, ...settled } });
      await tx.catalogueItem.updateMany({ where: { ...going, op: CATALOGUE_OP.DELETE, reasonCode: { not: null } }, data: { state: CATALOGUE_ITEM_STATE.LEFT_OUT, contentHash: null, ...settled } });
      await tx.catalogueItem.deleteMany({ where: { ...going, op: CATALOGUE_OP.DELETE, reasonCode: null } });
      await tx.catalogueBatch.update({ where: { id: batchId }, data: { state: CATALOGUE_BATCH_STATE.DONE, failedCount: refused.size, finishedAt: now } });
    });
  },

  /** Meta refused the whole call or failed the batch: nothing is known to have gone, so its items wait Pending for the next sync. */
  async abandon(batchId: string, now: Date): Promise<void> {
    await prisma.catalogueBatch.update({ where: { id: batchId }, data: { state: CATALOGUE_BATCH_STATE.DONE, finishedAt: now } });
  },
};
