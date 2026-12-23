import { Prisma } from "@prisma/client";
import { mediaImportService } from "@server/catalog/media-import.service";
import { productService } from "@server/catalog/product.service";
import type { SuggestionField, SuggestionFill } from "@server/catalog/suggestion-marks.types";
import { videoReadService, type VideoCaller, type VideoReadInput } from "@server/content/video/video-read.service";
import { SpendRefused, spendGuard } from "@server/content/writing/spend-guard";
import { VIDEO_READ_MAX_PHOTOS, VIDEO_SUGGESTION_MODE, type VideoRetryDTO, type VideoUploadDTO, type VideoUseDTO, type VideoSuggestionMode } from "@server/content/video/video.types";
import type { VideoReadUseInput } from "@/lib/validation/schemas/video-read.schema";
import { featureAccessService } from "@server/subscriptions/feature-access.service";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { istDayWindow, istMonthWindow } from "@server/shared/ist-windows";
import { prisma } from "@server/shared/prisma";

import { assistAskRepository } from "../assist-ask.repository";
import { countsAsNew, refusalForCounts } from "../assist-counts";
import { assistProblem, assistRefused } from "../assist-refusal";
import { assistSettings } from "../assist-settings";
import { ASSIST_PROBLEM, ASSIST_REFUSAL, LEDGERED_REFUSALS, SUGGESTION_STATUS, type AssistRefusal } from "../assist.types";
import { productMeasureService } from "../product-measure.service";
import { chatRecordService } from "../chat/chat-record.service";
import { CHAT_AUTHOR, CHAT_MESSAGE_KIND } from "../chat/chat.types";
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

/** Who acts, for the chat's line and the product's history: the shop's member, or the team. */
export interface VideoActor {
  userId: string;
  team: boolean;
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

  /**
   * Try again after a read that failed passing (D8): the product is not counted again and the ask stays one of its asks, since the
   * failed read gave nothing, but the money is checked and reserved again under the lock. With the video still in the store it is
   * queued at once; without it the upload starts again from the phone's copy (the same answer as a create's).
   */
  async retry(caller: VideoCaller, readId: string): Promise<VideoRetryDTO> {
    if ((await productService.ownerOf(caller.productId)) !== caller.orgId) throw new NotFoundError("Product not found");
    if (!(await featureAccessService.can(caller.orgId, FEATURE.AI_LISTING))) throw assistRefused(ASSIST_REFUSAL.FEATURE_OFF, null);
    const now = new Date();
    const priced = await videoReadService.pricing(now);
    if (!priced) throw new DomainError("Reading a video isn't available right now. You can still add photos.", { status: 503 });
    const held = await videoReadService.videoHeld(readId);
    let row;
    try {
      row = await prisma.$transaction(async (tx) => {
        await spendGuard.lockShop(tx, caller.orgId);
        return await videoReadService.retryIn(tx, caller, readId, priced, held, now);
      });
    } catch (error) {
      if (error instanceof SpendRefused) throw assistRefused(FROM_SPEND[error.reason], error.pausedUntil);
      throw error;
    }
    return await videoReadService.afterRetry(row);
  },

  /**
   * Use this video (D6, D7): the ticked frames become library photographs, joined to a draft's gallery after what is there (to the
   * form alone on a product on sale, Q15); a video shown to buyers is handed over; and the read's own suggestion is applied to a
   * draft's empty fields when nothing changed since the upload, with no call and no charge (Q13), whatever the feature's switch (the
   * read was paid for: ai-listing-assist Q33). Words, notes or photos changed: the device is told to write again. A use that fails
   * before it finishes is undone, so it can be repeated; every step is idempotent.
   */
  async use(caller: VideoCaller, readId: string, input: VideoReadUseInput, actor: VideoActor): Promise<VideoUseDTO> {
    const basis = await productService.assistBasis(caller.orgId, caller.productId);
    if (!basis) throw new NotFoundError("Product not found");
    const at = new Date();
    const read = await videoReadService.claimUse(caller, readId, at, basis.onSale);
    try {
      const ticked = input.frames ?? [];
      const room = await productService.galleryRoom(caller.orgId, caller.productId);
      // A video shown to buyers keeps one slot: the original is deleted once copied, so it cannot be the one left out.
      const taken = ticked.slice(0, Math.max(0, room - (read.showToBuyers && read.shownAssetId ? 1 : 0)));
      const frames: VideoUseDTO["frames"] = [];
      for (const n of taken) frames.push(await mediaImportService.fromFrame(caller.orgId, caller.userId, await videoReadService.frameBytes(read, n)));
      const shownRef = read.showToBuyers && read.shownAssetId ? await mediaImportService.refOf(caller.orgId, read.shownAssetId) : null;
      const shown = shownRef && read.shownAssetId ? { assetId: read.shownAssetId, ref: shownRef } : null;

      let version: number | null = null;
      if (!basis.onSale) {
        const items = [...frames.map((frame) => ({ kind: "IMAGE" as const, ref: frame.ref })), ...(shown ? [{ kind: "VIDEO" as const, ref: shown.ref }] : [])];
        if (items.length > 0) version = (await productService.appendToGallery(caller.orgId, caller.productId, items, { userId: actor.userId, team: actor.team }))?.version ?? null;
      }

      const suggestion = await this.suggestionFor(caller, read, basis, input, actor);
      await videoReadService.finishUse(read);
      const gallery = basis.onSale ? null : await productService.galleryOf(caller.orgId, caller.productId);
      return { readId, onSale: basis.onSale, version, gallery, frames, framesLeftOut: ticked.length - taken.length, shown: basis.onSale ? shown : null, suggestion };
    } catch (error) {
      await videoReadService.unuse(caller, readId, at);
      throw error;
    }
  },

  /** The read's suggestion for this use: applied, offered, to be written again, or none (Q13, D6). */
  async suggestionFor(caller: VideoCaller, read: Awaited<ReturnType<typeof videoReadService.claimUse>>, basis: { onSale: boolean; photoAssetIds: string[] }, input: VideoReadUseInput, actor: VideoActor): Promise<VideoUseDTO["suggestion"]> {
    const none = (mode: VideoSuggestionMode, writingId: string | null = null, offers: SuggestionFill = {}) => ({ mode, writingId, offers, applied: [] as SuggestionField[] });
    const fill = await videoReadService.storedSuggestion(read);
    if (Object.keys(fill).length === 0 || !read.writingId) return none(VIDEO_SUGGESTION_MODE.NONE);
    // The photos the read saw: one removed since means its suggestion would describe a photo that is gone (ai-listing-assist Q34).
    if (read.photoIds.some((id) => !basis.photoAssetIds.includes(id))) return none(VIDEO_SUGGESTION_MODE.PHOTOS_CHANGED);
    // The read saw at most the first six; the same ones, in the same order, are the photos it was paid to look at.
    const seen = basis.photoAssetIds.slice(0, VIDEO_READ_MAX_PHOTOS);
    const samePhotos = seen.length === read.photoIds.length && seen.every((id, i) => id === read.photoIds[i]);
    if (!samePhotos || (input.notes ?? "") !== "" || !videoReadService.wordsUnchanged(read, input.text)) return none(VIDEO_SUGGESTION_MODE.WRITE_AGAIN);
    await videoReadService.fileUnderProduct(read);
    if (basis.onSale) return none(VIDEO_SUGGESTION_MODE.OFFERED, read.writingId, fill);
    const applied = await productService.applySuggestion(caller.orgId, caller.productId, read.writingId, fill);
    // The fields are filled and marked: a bookkeeping failure after that must not undo the use, whose repeat would fill nothing.
    try {
      await assistAskRepository.pointAt(read.askId, read.writingId);
      await assistAskRepository.settle(read.askId, SUGGESTION_STATUS.WRITTEN, applied);
      await productMeasureService.suggested(caller.productId, caller.orgId, { applied: applied.length > 0, waitMs: 0 });
      if (applied.length > 0) {
        await chatRecordService.recordMessage({ productId: caller.productId, authorKind: actor.team ? CHAT_AUTHOR.TEAM : CHAT_AUTHOR.SHOP, authorId: actor.userId, kind: CHAT_MESSAGE_KIND.SUGGESTION, facts: applied });
      }
    } catch (error) {
      console.error("[video] a used read's suggestion was applied but not recorded", error);
    }
    return { mode: VIDEO_SUGGESTION_MODE.APPLIED, writingId: read.writingId, offers: fill, applied };
  },
};
