import { Prisma } from "@prisma/client";
import { productService } from "@server/catalog/product.service";
import { videoReadService, type VideoCaller, type VideoReadInput } from "@server/content/video/video-read.service";
import { SpendRefused, spendGuard } from "@server/content/writing/spend-guard";
import type { VideoUploadDTO } from "@server/content/video/video.types";
import { featureAccessService } from "@server/subscriptions/feature-access.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { istDayWindow, istMonthWindow } from "@server/shared/ist-windows";
import { prisma } from "@server/shared/prisma";

import { assistAskRepository } from "../assist-ask.repository";
import { countsAsNew, refusalForCounts } from "../assist-counts";
import { assistProblem, assistRefused } from "../assist-refusal";
import { assistSettings } from "../assist-settings";
import { ASSIST_PROBLEM, ASSIST_REFUSAL, LEDGERED_REFUSALS, type AssistRefusal } from "../assist.types";
import { FROM_SPEND } from "./assist.service";

/**
 * A video as one ask (video-input D8): listing owns the counts and calls content, never the reverse. The product is the ask's
 * subject, so a video and a suggestion on the same product are one product against the shop's day (ai-listing-assist D12); the
 * money is reserved under the same lock before any upload (Q14). The result of the read is the video's own, never this ask's, so
 * the ask row is left without a status: a replay of its id through `suggest` reads as still being written, as it should.
 */

/** A decision under the lock that rolls the transaction back and is recorded after it. */
class Refused extends Error {
  constructor(readonly reason: AssistRefusal, readonly until: Date | null) {
    super(reason);
  }
}

/** The same ask id already made its read; carried out of the transaction as the answer. */
class Replayed extends Error {
  constructor(readonly upload: VideoUploadDTO) {
    super("replayed");
  }
}

const subjectOf = (productId: string) => `product:${productId}`;
const isRepeatedAskId = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

export const videoAskService = {
  /**
   * The create (D3, D8): replay a seen `askId`; then the shop's switch; then, under the shop's lock, the one-read-at-a-time rule,
   * the counts and the money, all or nothing; then the multipart upload, begun after the commit.
   */
  async create(caller: VideoCaller, input: VideoReadInput): Promise<VideoUploadDTO> {
    const seen = await videoReadService.replay(caller, input.askId);
    if (seen) return seen;

    // A product of another shop reads as not found, never as forbidden.
    if ((await productService.ownerOf(caller.productId)) !== caller.orgId) throw new NotFoundError("Product not found");
    // The admin twins reach here without `withOrg`'s check (ai-listing-assist D16).
    if (!(await featureAccessService.can(caller.orgId, FEATURE.AI_LISTING))) throw assistRefused(ASSIST_REFUSAL.FEATURE_OFF, null);

    const now = new Date();
    const priced = await videoReadService.pricing(now);
    if (!priced) throw new DomainError("Reading a video isn't available right now. You can still add photos.", { status: 503 });

    const settings = assistSettings();
    const subjectKey = subjectOf(caller.productId);
    let row;
    try {
      row = await prisma.$transaction(async (tx) => {
        await spendGuard.lockShop(tx, caller.orgId);
        // A second tap with the same id that waited on the lock finds the first's read: it is that read, not "still being read".
        const first = await videoReadService.replay(caller, input.askId, tx);
        if (first) throw new Replayed(first);
        if (await videoReadService.inProgress(tx, caller.productId, now)) throw new ConflictError("Your video is still being read.");
        const prior = await assistAskRepository.unrefusedOn(subjectKey, tx);
        const asNew = countsAsNew(prior, settings.asksPerProduct);
        if (asNew) {
          const counted = {
            today: await assistAskRepository.countedBetween(caller.orgId, istDayWindow(now), tx),
            thisMonth: await assistAskRepository.countedBetween(caller.orgId, istMonthWindow(now), tx),
          };
          const refusal = refusalForCounts(counted, settings);
          if (refusal) throw new Refused(refusal, refusal === ASSIST_REFUSAL.SHOP_MONTH ? istMonthWindow(now).end : null);
        }
        const made = await videoReadService.create(tx, caller, input, priced, now);
        await assistAskRepository.insert({ askId: input.askId, orgId: caller.orgId, subjectKey, attempt: prior.length + 1, countedAsNew: asNew, writingId: made.writingId! }, tx);
        return made;
      });
    } catch (error) {
      if (error instanceof Replayed) return error.upload;
      const refusal = error instanceof Refused ? { reason: error.reason, until: error.until } : error instanceof SpendRefused ? { reason: FROM_SPEND[error.reason], until: error.pausedUntil } : null;
      if (refusal) {
        if (LEDGERED_REFUSALS.includes(refusal.reason)) {
          // A failure to record must not turn the refusal into a 500.
          await assistAskRepository.insertRefused({ askId: input.askId, orgId: caller.orgId, subjectKey, attempt: 1 }, refusal.reason).catch((cause: unknown) => console.error("[video] refusal not recorded", cause));
        }
        throw assistRefused(refusal.reason, refusal.until);
      }
      if (isRepeatedAskId(error)) {
        // Two taps with one ask id met under the lock (the second is the first's replay), or the id was used for something else.
        const first = await videoReadService.replay(caller, input.askId);
        if (first) return first;
        // The id is spent: it was cancelled (the ask row outlives the read) or belongs to another product. The device mints a new id per tap.
        throw assistProblem(ASSIST_PROBLEM.ASK_NOT_THIS_PRODUCT, "That ask was already used. Start again.", 409);
      }
      throw error;
    }
    return await videoReadService.begin(row);
  },
};
