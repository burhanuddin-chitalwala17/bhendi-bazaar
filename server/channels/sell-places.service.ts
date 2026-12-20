import { CHANNEL_LABELS } from "@server/shared/channels";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { startListingsSpec } from "@server/shared/jobs/start-listings.job";
import { productService } from "@server/catalog/product.service";
import type { ProductSellBasis } from "@server/catalog/product-sell.types";
import { channelReadinessService, reasonsOf, type ChannelVerdict, type ReadinessSubject } from "@server/listing/channel-readiness.service";
import { channelMapRepository } from "@server/listing/channel-map.repository";
import { channelSetupService } from "@server/listing/channel-setup.service";
import { shopfrontFeedService, type FeedSubject } from "@server/listing/shopfront-feed.service";

import { CONNECTION_STATE, isMarketplaceChannel, type MarketplaceChannel } from "./channel-connection.types";
import { channelConnectionRepository } from "./channel-connection.repository";
import { channelPlan } from "./channel-plan";
import { platformListingService } from "./platform-listing.service";
import type { PlaceStatus } from "./platform-listing.types";
import { providerFor } from "./providers";
import { refusalIssues } from "./listing-refusal";
import { bulkCount, bulkKept, hardReasonOf, needsOf, stateFromReadiness } from "./sell-places";
import {
  SELL_STATE,
  type BulkKeptDTO,
  type BulkPlacesDTO,
  type ChatSendDTO,
  type ListingRefusalDTO,
  type KeptChannelsDTO,
  type MarketplacePlaceDTO,
  type SellPlacesDTO,
  type SellPlacesPreviewInput,
  type SellState,
} from "./sell-places.types";

/**
 * "Where it will sell" (sale-preview D1): one read that joins readiness per channel, whether a listing can be made from
 * here, the family rule, the Channels plan and the shop's feeds. It writes nothing and calls no marketplace; a state it
 * cannot read comes back `unread` and never stops the other rows. Advice, never permission (ADR-0053): only `keep`
 * drops a channel, and only for a hard reason.
 */

/** A connected marketplace's connection row, reduced to what a place needs. */
const connectedMarketplaces = async (orgId: string) =>
  (await channelConnectionRepository.forOrg(orgId)).filter((c) => isMarketplaceChannel(c.channel) && c.state !== CONNECTION_STATE.DISCONNECTED);

async function basisOf(orgId: string, productId: string): Promise<ProductSellBasis> {
  const basis = (await productService.sellBases(orgId, [productId])).get(productId);
  if (!basis) throw new NotFoundError("Product");
  return basis;
}

/** The marketplace type each channel publishes this product's type and kind to, or null (readiness picks the same row). */
async function categoriesOf(channels: readonly MarketplaceChannel[], bases: readonly ProductSellBasis[]): Promise<Map<string, string | null>> {
  const types = [...new Set(bases.flatMap((b) => (b.productType ? [b.productType] : [])))];
  const out = new Map<string, string | null>();
  for (const channel of channels) {
    const rows = await channelSetupService.publishing(channel, types);
    for (const b of bases) out.set(`${channel}:${b.id}`, channelSetupService.publishingOf(rows, b.productType, b.kind));
  }
  return out;
}

/** The feeds' view of a product: the saved one, or the device's unsaved words and photographs (Q12). */
const feedSubject = (basis: ProductSellBasis, subject: ReadinessSubject, unsaved?: SellPlacesPreviewInput): FeedSubject => ({
  id: basis.id, productType: subject.productType, kind: subject.kind,
  description: unsaved?.description ?? basis.description, photoRefs: unsaved?.photos ?? basis.photoRefs,
  stock: basis.stock, biddingHeld: basis.biddingHeld,
});

async function read(orgId: string, basis: ProductSellBasis, subject: ReadinessSubject, familyId: string | null, unsaved?: SellPlacesPreviewInput): Promise<SellPlacesDTO> {
  const plan = await channelPlan.can(orgId);
  const connections = await connectedMarketplaces(orgId);
  const channels = connections.map((c) => c.channel as MarketplaceChannel);
  const withSubject = { ...basis, productType: subject.productType, kind: subject.kind };

  // The rows read independently, so one failing leaves the rest (P3 Retryable).
  const [statuses, categories, verdicts, feeds] = await Promise.all([
    platformListingService.placeStatuses(orgId, basis.id, basis.onSale && !basis.archived).catch((): null => null),
    categoriesOf(channels, [withSubject]),
    channels.length === 0 ? new Map() : channelReadinessService.forProductsOn(channels, [{ id: basis.id, ...subject }]).catch((): null => null),
    shopfrontFeedService.placesFor(orgId, plan, [feedSubject(basis, subject, unsaved)]),
  ]);

  const marketplaces = connections.map((connection): MarketplacePlaceDTO => {
    const channel = connection.channel as MarketplaceChannel;
    const status: PlaceStatus | undefined = statuses?.find((s) => s.channel === channel);
    const place = { channel, label: CHANNEL_LABELS[channel], needs: [], moreNeeds: 0, status: status?.status ?? null };
    const hard = hardReasonOf({
      plan, connected: connection.state === CONNECTION_STATE.CONNECTED, canCreate: providerFor(channel).listingRules.canCreate,
      inFamily: familyId !== null, category: categories.get(`${channel}:${basis.id}`) ?? null,
    });
    if (hard) return { ...place, state: hard };
    if (!statuses || status?.unread || !verdicts) return { ...place, state: SELL_STATE.UNREAD };
    const report = verdicts.get(basis.id)?.find((v: ChannelVerdict) => v.channel === channel)?.report;
    const asked = report ? needsOf(reasonsOf(report.problems)) : { needs: [], more: 0 };
    return asked.needs.length > 0 ? { ...place, state: SELL_STATE.NEEDS, needs: asked.needs, moreNeeds: asked.more } : { ...place, state: SELL_STATE.READY };
  });
  return { productId: basis.id, marked: basis.suggestionMarks, marketplaces, feeds: feeds.get(basis.id) ?? [] };
}

/**
 * Each product's state on each of `channels` for a bulk Put on sale (D5): a hard reason first, as `keep` finds it, then what the
 * channel's readiness says of the product's stored facts. Reads the plan, connections, categories and verdicts once for all.
 */
async function statesOf(orgId: string, bases: readonly ProductSellBasis[], channels: readonly MarketplaceChannel[]): Promise<Map<string, Map<MarketplaceChannel, SellState>>> {
  const plan = await channelPlan.can(orgId);
  const connections = new Map((await connectedMarketplaces(orgId)).map((c) => [c.channel, c]));
  const categories = await categoriesOf(channels, bases);
  const states = new Map<string, Map<MarketplaceChannel, SellState>>(bases.map((b) => [b.id, new Map()]));
  const open: MarketplaceChannel[] = [];
  for (const basis of bases) {
    for (const channel of channels) {
      const hard = hardReasonOf({
        plan, connected: connections.get(channel)?.state === CONNECTION_STATE.CONNECTED, canCreate: providerFor(channel).listingRules.canCreate,
        inFamily: basis.familyId !== null, category: categories.get(`${channel}:${basis.id}`) ?? null,
      });
      if (hard) states.get(basis.id)!.set(channel, hard);
      else if (!open.includes(channel)) open.push(channel);
    }
  }
  if (open.length === 0) return states;
  // One failing read leaves every open row `unread`, never a throw: the sale goes on without the marketplaces (hld D2).
  const verdicts = await channelReadinessService.forProductsOn(open, bases.map((b) => ({ id: b.id, productType: b.productType, kind: b.kind, facts: b.facts }))).catch((error): null => { console.error(`[channels] bulk readiness read failed: ${error instanceof Error ? error.name : "error"}`); return null; });
  for (const basis of bases) {
    for (const channel of open) {
      if (states.get(basis.id)!.has(channel)) continue;
      const report = verdicts?.get(basis.id)?.find((v: ChannelVerdict) => v.channel === channel)?.report;
      const asks = report ? needsOf(reasonsOf(report.problems)).needs.length > 0 : false;
      states.get(basis.id)!.set(channel, stateFromReadiness(verdicts !== null, asks));
    }
  }
  return states;
}

export const sellPlacesService = {
  /** The product as saved (D1). Another shop's product is not found. */
  async forProduct(orgId: string, productId: string): Promise<SellPlacesDTO> {
    const basis = await basisOf(orgId, productId);
    const subject: ReadinessSubject = { productType: basis.productType, kind: basis.kind, facts: basis.facts };
    return await read(orgId, basis, subject, basis.familyId);
  },

  /** The product with the device's unsaved values (Q12): filled as a save fills them, nothing written. */
  async preview(orgId: string, productId: string, input: SellPlacesPreviewInput): Promise<SellPlacesDTO> {
    const basis = await basisOf(orgId, productId);
    const subject = await channelReadinessService.unsavedSubject(orgId, input);
    return await read(orgId, basis, subject, input.familyId ?? null, input);
  },

  /**
   * Which of the asked-for channels each product keeps at Put on sale (D2): only a hard reason drops one, never missing facts
   * (ADR-0053). Reads the shop's plan, connections and categories once for all the products; a product that is not the shop's
   * is not found.
   */
  async keep(orgId: string, productIds: readonly string[], channels: readonly MarketplaceChannel[]): Promise<KeptChannelsDTO[]> {
    const bases = await productService.sellBases(orgId, productIds);
    const asked = [...new Set(channels)];
    const listed = productIds.map((id) => bases.get(id) ?? null);
    if (listed.includes(null)) throw new NotFoundError("Product");
    if (asked.length === 0) return productIds.map((productId) => ({ productId, kept: [], dropped: [] }));

    const plan = await channelPlan.can(orgId);
    const connections = new Map((await connectedMarketplaces(orgId)).map((c) => [c.channel, c]));
    const categories = await categoriesOf(asked, listed as ProductSellBasis[]);
    return (listed as ProductSellBasis[]).map((basis) => {
      const kept: MarketplaceChannel[] = [];
      const dropped: KeptChannelsDTO["dropped"] = [];
      for (const channel of asked) {
        const connection = connections.get(channel);
        const reason = hardReasonOf({
          plan, connected: connection?.state === CONNECTION_STATE.CONNECTED, canCreate: providerFor(channel).listingRules.canCreate,
          inFamily: basis.familyId !== null, category: categories.get(`${channel}:${basis.id}`) ?? null,
        });
        if (reason) dropped.push({ channel, reason });
        else kept.push(channel);
      }
      return { productId: basis.id, kept, dropped };
    });
  },
  /**
   * Add marketplaces to a product already on sale (D4, Q2): kept as at Put on sale, then the same start-listings job, so a
   * listing is made and sent exactly as the first sale would have. A draft or an archived product is a conflict: its sale
   * has not happened. Nothing is written to the product.
   */
  async add(orgId: string, productId: string, channels: readonly MarketplaceChannel[]): Promise<KeptChannelsDTO> {
    const basis = await basisOf(orgId, productId);
    if (!basis.onSale || basis.archived) throw new ConflictError("Put it on sale first, then add a marketplace.");
    const [kept] = await this.keep(orgId, [productId], channels);
    if (kept.kept.length > 0) await prisma.$transaction((tx) => enqueue(tx, startListingsSpec, { orgId, productId, channels: kept.kept }));
    return kept;
  },

  /**
   * What a bulk Put on sale carries for each product (D5, A9): only the asked-for marketplaces that are READY for it, so no
   * per-product choice is asked. A product that is not the shop's has no entry (the batch's own check refuses it); another
   * kind of marketplace state is reported as the reason it was not started.
   */
  async keepReady(orgId: string, productIds: readonly string[], channels: readonly MarketplaceChannel[]): Promise<BulkKeptDTO[]> {
    const asked = [...new Set(channels)];
    if (asked.length === 0 || productIds.length === 0) return [];
    const bases = [...(await productService.sellBases(orgId, productIds)).values()];
    const states = await statesOf(orgId, bases, asked);
    return bases.map((basis) => bulkKept(basis.id, asked, states.get(basis.id)!));
  },

  /**
   * B7's counts per connected marketplace over the ticked products (D5): how many would be started, how many still need facts,
   * how many it cannot take from here. A read: no marketplace is called and nothing is written.
   */
  async bulkPreview(orgId: string, productIds: readonly string[]): Promise<BulkPlacesDTO> {
    const bases = [...(await productService.sellBases(orgId, productIds)).values()];
    if (bases.length !== new Set(productIds).size) throw new NotFoundError("Product");
    const connected = (await connectedMarketplaces(orgId)).map((c) => c.channel as MarketplaceChannel);
    if (connected.length === 0) return { products: bases.length, marketplaces: [] };
    const states = await statesOf(orgId, bases, connected);
    return { products: bases.length, marketplaces: connected.map((channel) => bulkCount(channel, CHANNEL_LABELS[channel], bases.map((b) => states.get(b.id)!.get(channel)!))) };
  },

  /**
   * The chat's "Save and send to {marketplace}" after its set saved (D6): `add` for the one marketplace it named. A draft has
   * no sale to add to (nothing sent); a marketplace that cannot take it comes back dropped with its reason; any other fault
   * is `sendFailed`. The saved answers stand whatever happens here (hld D2).
   */
  async sendAfterSave(orgId: string, productId: string, channel: MarketplaceChannel): Promise<ChatSendDTO> {
    try {
      return { sent: await this.add(orgId, productId, [channel]), sendFailed: false };
    } catch (error) {
      if (error instanceof ConflictError) return { sent: null, sendFailed: false };
      if (!(error instanceof DomainError)) console.error(`[channels] chat send to ${channel} failed: ${error instanceof Error ? error.name : "error"}`);
      return { sent: null, sendFailed: true };
    }
  },

  /**
   * What a marketplace turned a product's listing down for, each issue with the fact that answers it (D6), so the chat opens its card
   * on that question; an issue with no fact opens the listing screen. Null when nothing is refused. A read: no marketplace is called.
   */
  async refusal(orgId: string, productId: string, channel: MarketplaceChannel): Promise<ListingRefusalDTO | null> {
    const complaint = await platformListingService.complaint(orgId, productId, channel);
    if (!complaint) return null;
    const basis = await basisOf(orgId, productId);
    const rows = basis.productType && complaint.issues.some((i) => i.attribute && !i.need && !i.field)
      ? (await channelMapRepository.registersFor({ channels: [channel], productTypes: [basis.productType], lists: [] })).attributes
      : [];
    return { channel, label: CHANNEL_LABELS[channel], issues: refusalIssues(complaint, rows) };
  },
};
