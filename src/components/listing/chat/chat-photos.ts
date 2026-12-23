import { judgeCapture, type CaptureWarning } from "@server/catalog/capture-checks";
import { analyseCapture } from "@/lib/image/capture-checks";
import { MAX_MEDIA_PER_PRODUCT } from "@server/catalog/media";
import { PHOTO_COPY } from "./chat-copy";

/** What the phone alone makes of one picked photo (Q10): its warnings, or null when it could not look. */
export async function judgePhoto(file: File): Promise<CaptureWarning[] | null> {
  const frame = await analyseCapture(file);
  return frame ? judgeCapture({ ...frame, role: null }) : null;
}

/**
 * "2 photos · both look clear and bright. A close-up of the print helps buyers most." (C2 Partial). With a warning, its words;
 * with a photo the phone could not look at, only the count; never a claim it did not check (Q10).
 */
export function photoNote(count: number, verdicts: ReadonlyArray<CaptureWarning[] | null>): string | null {
  if (count === 0) return null;
  const known = verdicts.filter((v): v is CaptureWarning[] => v !== null);
  const warn = known.flat()[0];
  if (warn) return PHOTO_COPY.count(count, warn.message);
  if (known.length < count || known.length === 0) return `${count} ${count === 1 ? "photo" : "photos"}`;
  const clear = PHOTO_COPY.count(count, PHOTO_COPY.allClear(count));
  return count < 3 ? `${clear} ${PHOTO_COPY.closeUpHint}` : clear;
}

export const MAX_PHOTOS = MAX_MEDIA_PER_PRODUCT;
/** The four named slots come first; "+ Add more" follows up to today's ten (C2 Many items). */
export const SLOTS = 4;
