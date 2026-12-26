import { SUGGESTION_STATUS, type AssistUsageDTO, type SuggestionResultDTO } from "@server/listing/assist.types";
import { VIDEO_SUGGESTION_MODE, type VideoGalleryDTO, type VideoUseDTO } from "@server/content/video/video.types";
import type { ProductMediaInput } from "@server/catalog/media";
import { MAX_MEDIA_PER_PRODUCT } from "@server/catalog/media";

/** What a use of a read did with its suggestion, for the screen to act on (video-input D6, Q13). Pure, so the rules are tested alone. */
export const AFTER_USE = { SHOW: "show", WRITE_AGAIN: "write_again", PHOTOS_CHANGED: "photos_changed", NOTHING: "nothing" } as const;
export type AfterUse = (typeof AFTER_USE)[keyof typeof AFTER_USE];

export function afterUse(use: VideoUseDTO): AfterUse {
  switch (use.suggestion.mode) {
    case VIDEO_SUGGESTION_MODE.APPLIED:
    case VIDEO_SUGGESTION_MODE.OFFERED:
      return AFTER_USE.SHOW;
    case VIDEO_SUGGESTION_MODE.WRITE_AGAIN:
      return AFTER_USE.WRITE_AGAIN;
    case VIDEO_SUGGESTION_MODE.PHOTOS_CHANGED:
      return AFTER_USE.PHOTOS_CHANGED;
    default:
      return AFTER_USE.NOTHING;
  }
}

/** Only used where the surface already holds the real figures: nothing here is adopted into the count line. */
const NO_USAGE: AssistUsageDTO = { today: 0, thisMonth: 0, dailyLimit: 0, monthlyLimit: 0, dayLeft: 0, monthLeft: 0, left: 0, limitedBy: "day", showCount: false, standing: null };

/**
 * The read's own suggestion as the reply a surface already knows how to show (ai-listing-assist W3, listing-chat C3): the server has
 * applied or offered it with no call, so nothing is counted here and `askedOnProduct` stays 0.
 */
export function resultOfUse(use: VideoUseDTO, photos: number, usage: AssistUsageDTO | null): SuggestionResultDTO {
  const { suggestion } = use;
  return {
    askId: use.readId,
    status: SUGGESTION_STATUS.WRITTEN,
    writingId: suggestion.writingId,
    offers: suggestion.offers,
    applied: suggestion.applied,
    dropped: [],
    contactStripped: false,
    onSale: use.onSale,
    photosUsed: photos,
    askedOnProduct: 0,
    questions: [],
    questionsTotal: 0,
    usage: usage ?? NO_USAGE,
    replayed: false,
  };
}

/** A draft's gallery as the form holds it: an item already there keeps what the form knows of it (its description). */
export function formMediaOf(gallery: VideoGalleryDTO, current: readonly ProductMediaInput[]): ProductMediaInput[] {
  return gallery.media.map((item) => current.find((held) => held.ref === item.ref) ?? { kind: item.kind, ref: item.ref, isThumbnail: item.isThumbnail, slot: item.slot });
}

/** The server's gallery first, then what the shop added here that no save has taken yet. */
export function mergedMedia(server: readonly ProductMediaInput[], current: readonly ProductMediaInput[]): ProductMediaInput[] {
  return [...server, ...current.filter((item) => !server.some((held) => held.ref === item.ref))].slice(0, MAX_MEDIA_PER_PRODUCT);
}

/**
 * The gallery after the server moved it, with what the shop did in the form kept: the form's own order and removals stand, and only
 * what the server added since the last save (`held` is what that save took) joins the end. An item the form removed that the server
 * still holds is therefore not brought back, and the next save carries the removal.
 */
export function adoptedMedia(server: readonly ProductMediaInput[], current: readonly ProductMediaInput[], held: readonly string[]): ProductMediaInput[] {
  const added = server.filter((item) => !held.includes(item.ref) && !current.some((mine) => mine.ref === item.ref));
  return [...current, ...added].slice(0, MAX_MEDIA_PER_PRODUCT);
}

/** On a product on sale the ticked frames and a shown video are for the form to add; Save sends them (Q15). */
export function addedOnSale(use: VideoUseDTO, current: readonly ProductMediaInput[]): ProductMediaInput[] {
  const items: ProductMediaInput[] = [
    ...use.frames.map((frame): ProductMediaInput => ({ kind: "IMAGE", ref: frame.ref, isThumbnail: false, slot: null })),
    ...(use.shown ? [{ kind: "VIDEO" as const, ref: use.shown.ref, isThumbnail: false, slot: null }] : []),
  ];
  return [...current, ...items.filter((item) => !current.some((held) => held.ref === item.ref))].slice(0, MAX_MEDIA_PER_PRODUCT);
}

/** The gallery a chat save sends: what the server holds whole (kinds, slots, cover), then photos that landed since. A save replaces the gallery. */
export function chatMediaOf(adopted: readonly ProductMediaInput[], landed: readonly string[]): ProductMediaInput[] {
  const fresh = landed.filter((ref) => !adopted.some((item) => item.ref === ref));
  return [...adopted, ...fresh.map((ref, i): ProductMediaInput => ({ kind: "IMAGE", ref, isThumbnail: adopted.length === 0 && i === 0, slot: null }))];
}
