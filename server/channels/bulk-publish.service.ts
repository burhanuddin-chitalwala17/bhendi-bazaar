import { productService } from "@server/catalog/product.service";
import { channelFitService } from "@server/content/channel-fit.service";
import { isAiMade } from "@server/content/enhancement.types";
import { channelReadinessService, type NotReadyReason } from "@server/listing/channel-readiness.service";
import { LISTING_PROBLEM } from "@server/listing/channel-readiness.types";

import { catalogueSubject, photoAndTextProblems, planBulk, type BulkProblem } from "./bulk-plan";
import { BULK_FIX, type BulkOverviewDTO } from "./bulk-publish.types";
import { channelConnectionRepository } from "./channel-connection.repository";
import { CONNECTION_STATE, SOCIAL_PLATFORM, isMarketplaceChannel, type ListingSource, type MarketplaceChannel } from "./channel-connection.types";
import { channelListingReads } from "./channel-listing.read.repository";
import { catalogueRepository } from "./whatsapp-catalogue/catalogue.repository";

/** The bulk page's read model (bulk-publish D1, D4): counts and fix groups per channel. A read; nothing is sent. */

function readinessProblems(reasons: readonly NotReadyReason[] | undefined): BulkProblem[] {
  return (reasons ?? []).map((r): BulkProblem => {
    if (r.kind === LISTING_PROBLEM.NO_CATEGORY) return { fix: BULK_FIX.NO_CATEGORY };
    if (r.kind === LISTING_PROBLEM.MISSING_FIELD) return { fix: BULK_FIX.MISSING_FIELD, label: r.label };
    const fix = r.kind === LISTING_PROBLEM.MISSING_FACT ? BULK_FIX.MISSING_FACT : BULK_FIX.UNMAPPED_VALUE;
    return { fix, fact: r.fact, label: r.label };
  });
}

/** Every product of the shop on one marketplace, counted and grouped; a run starts from its ready ones (D3). */
export async function marketplacePlan(orgId: string, channel: MarketplaceChannel, connectionId: string) {
  const [products, listed, sent, notReady] = await Promise.all([
    productService.forBulk(orgId),
    channelListingReads.productIdsListedOn(connectionId),
    channelListingReads.productIdsSentOn(connectionId),
    channelReadinessService.notReadyOn(orgId, channel),
  ]);
  return planBulk(products.map((p) => ({
    id: p.id,
    archived: p.archivedAt !== null,
    there: listed.has(p.id) || sent.has(p.id),
    problems: [
      ...photoAndTextProblems({
        description: p.description,
        photos: p.media.map((m) => ({
          aiMade: isAiMade(m.asset?.transform),
          tooSmall: channelFitService.tooSmall({ width: m.asset?.width ?? null, height: m.asset?.height ?? null }, channel),
        })),
      }),
      ...readinessProblems(notReady.get(p.id)),
    ],
  })));
}

async function whatsapp(orgId: string, connectionId: string) {
  const [products, items] = await Promise.all([productService.forBulk(orgId), catalogueRepository.states(connectionId)]);
  const byProduct = new Map(items.map((item) => [item.productId, item]));
  return planBulk(products.map((p) => catalogueSubject({ id: p.id, archived: p.archivedAt !== null }, byProduct.get(p.id))));
}

export const bulkPublishService = {
  /** Null when the shop has never connected this channel: there is nothing to count against. */
  async overview(orgId: string, source: ListingSource): Promise<BulkOverviewDTO | null> {
    const connection = await channelConnectionRepository.find(orgId, source);
    if (!connection || connection.state === CONNECTION_STATE.DISCONNECTED) return null;
    const plan = isMarketplaceChannel(source)
      ? await marketplacePlan(orgId, source, connection.id)
      : source === SOCIAL_PLATFORM.WHATSAPP
        ? await whatsapp(orgId, connection.id)
        : null;
    if (!plan) return null;
    return { source, connected: connection.state === CONNECTION_STATE.CONNECTED, counts: plan.counts, groups: plan.groups };
  },
};
