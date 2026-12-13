import { productService } from "@server/catalog/product.service";
import { channelConnectionRepository } from "../channel-connection.repository";
import { CONNECTION_STATE } from "../channel-connection.types";
import { SOCIAL_PLATFORM } from "../social/types";
import { catalogueLine } from "./catalogue-line";
import { whatsappCatalogue } from "./catalogue-sync.service";
import { CATALOGUE_STATE, catalogueRepository } from "./catalogue.repository";
import {
  SHOWN_LEFT_OUT,
  type CatalogueDetailsDTO,
  CATALOGUE_SYNC_RESULT,
  type CatalogueSyncNowDTO,
  type WhatsAppCatalogueDTO,
} from "./catalogue-view.types";

/** The WhatsApp card's catalogue line, its details and Sync now (whatsapp-catalogue D7, Q8). Reads; Sync now only queues. */

/** Rows per details group: the counts say how many more there are. */
const DETAIL_ROWS = 100;
const SHOWN = new Set<string>([CONNECTION_STATE.CONNECTED, CONNECTION_STATE.NEEDS_RECONNECT]);

/** The shop's number with a live catalogue; a settling one is whatsapp-catalogue-import's to show. */
async function liveCatalogue(orgId: string) {
  const connection = await channelConnectionRepository.find(orgId, SOCIAL_PLATFORM.WHATSAPP);
  if (!connection || !SHOWN.has(connection.state)) return null;
  const catalogue = await catalogueRepository.catalogueOf(connection.id);
  if (!catalogue || catalogue.state !== CATALOGUE_STATE.LIVE) return null;
  return { connectionId: connection.id, connected: connection.state === CONNECTION_STATE.CONNECTED };
}

export const whatsappCatalogueView = {
  async line(orgId: string, now = new Date()): Promise<WhatsAppCatalogueDTO | null> {
    const live = await liveCatalogue(orgId);
    if (!live) return null;
    return catalogueLine({ connected: live.connected, ...(await catalogueRepository.summary(live.connectionId)) }, now);
  },

  async details(orgId: string): Promise<CatalogueDetailsDTO | null> {
    const live = await liveCatalogue(orgId);
    if (!live) return null;
    const [summary, rows] = await Promise.all([catalogueRepository.summary(live.connectionId), catalogueRepository.detailRows(live.connectionId, DETAIL_ROWS)]);
    // Scoped to the shop: an item row names a product id, never trusted to be the shop's own.
    const products = await productService.forMessage(orgId, [...rows.refused, ...rows.leftOut].map((r) => r.productId));
    const names = new Map(products.map((p) => [p.id, p.name]));
    const named = <T extends { productId: string }>(list: T[]) => list.filter((r) => names.has(r.productId));
    return {
      inCatalogue: summary.sent,
      leftOut: SHOWN_LEFT_OUT.map((reason) => ({
        reason,
        count: summary.leftOutBy[reason] ?? 0,
        products: named(rows.leftOut.filter((r) => r.reasonCode === reason)).map((r) => ({ productId: r.productId, name: names.get(r.productId)!, metaReason: null })),
      })).filter((group) => group.count > 0),
      refused: {
        count: summary.refused,
        products: named(rows.refused).map((r) => ({ productId: r.productId, name: names.get(r.productId)!, metaReason: r.metaReason })),
      },
    };
  },

  /** Sync now (D7): one waiting sync per number a minute, however often it is tapped. */
  async syncNow(orgId: string, now = new Date()): Promise<CatalogueSyncNowDTO> {
    const live = await liveCatalogue(orgId);
    if (!live?.connected) return { result: CATALOGUE_SYNC_RESULT.NOT_LIVE, queuedAt: null };
    await whatsappCatalogue.requestSync(orgId, live.connectionId, 0);
    return { result: CATALOGUE_SYNC_RESULT.QUEUED, queuedAt: now.toISOString() };
  },
};
