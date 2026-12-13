import { MediaAssetKind, MediaAssetState } from "@prisma/client";
import { z } from "zod";

import { mediaAssetService } from "@server/catalog/media-asset.service";
import { renditionUrl } from "@server/content/renditions.service";
import { NotFoundError } from "@server/shared/domain-error";
import { registerDestinationPlug, type DestinationToPublish, type PostDestinationPlug, type PublishOutcome } from "./destinations";
import { POST_COPY, POST_DESTINATION_KIND, POST_SHAPE, STATUS_SURFACE } from "./post.types";

/** A picked asset is gone or not ready at its time: the Status fails with a reason (post-composer D7). */
export const STATUS_MEDIA_MISSING = "MEDIA_MISSING";

/**
 * The WhatsApp Status plug (whatsapp-status-kit D1): WhatsApp lets no app post a Status, so at the post's time
 * each picture is made at 9:16 and the destination is handed to the shop as Ready; the hub tells the shop.
 * Needs no connection (Q7) and calls no platform.
 */
async function prepare(destination: DestinationToPublish): Promise<PublishOutcome> {
  for (const id of destination.mediaIds) {
    let asset;
    try {
      ({ asset } = await mediaAssetService.assetDetail(destination.orgId, id));
    } catch (error) {
      if (error instanceof NotFoundError) return missing();
      throw error;
    }
    if (asset.state !== MediaAssetState.READY) return missing();
    // A video goes as its stored MP4, read by the handoff page; only a picture needs making (D2).
    if (asset.kind !== MediaAssetKind.VIDEO) await renditionUrl(destination.orgId, asset.id, STATUS_SURFACE);
  }
  return { result: "ready" };
}

const missing = (): PublishOutcome => ({ result: "failed", code: STATUS_MEDIA_MISSING, text: POST_COPY.mediaMissing, temporary: false });

export const statusHandoffPlug: PostDestinationPlug = registerDestinationPlug({
  kind: POST_DESTINATION_KIND.WA_STATUS,
  // Every picture of a carousel is shared together, each its own Status (Q10).
  accepts: (shape) => shape !== POST_SHAPE.MIXED,
  fieldsSchema: z.object({}).strict(),
  connectionNeeded: async () => false,
  publish: prepare,
});
