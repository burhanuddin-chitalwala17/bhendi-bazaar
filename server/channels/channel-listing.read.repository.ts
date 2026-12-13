import { prisma } from "@server/shared/prisma";
import { PUBLISH_STATE } from "./platform-listing.types";

/** Reads of `ChannelListing` and `PlatformListing` for the bulk page, split out by caller as the pinned writer asks (file-size). */
export const channelListingReads = {
  /** Products on the marketplace now through this connection: linked, and not gone at the last read (bulk-publish D1). */
  async productIdsListedOn(connectionId: string): Promise<Set<string>> {
    const rows = await prisma.channelListing.findMany({
      where: { connectionId, productId: { not: null }, goneAt: null },
      select: { productId: true },
    });
    return new Set(rows.map((row) => row.productId as string));
  },

  /** Products we sent or are sending through this connection, before a read brings them into the mirror (bulk-publish D1, R6). */
  async productIdsSentOn(connectionId: string): Promise<Set<string>> {
    const rows = await prisma.platformListing.findMany({
      where: { connectionId, productId: { not: null }, OR: [{ sentAt: { not: null } }, { publishState: { not: PUBLISH_STATE.IDLE } }] },
      select: { productId: true },
    });
    return new Set(rows.map((row) => row.productId as string));
  },
};
