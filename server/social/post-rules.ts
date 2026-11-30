import {
  POST_CAPTION_MAX,
  POST_COPY,
  POST_DESTINATION_STATE,
  POST_HASHTAGS_MAX,
  POST_MEDIA_KIND,
  POST_SCHEDULE_DAYS_MAX,
  POST_SHAPE,
  STATUS_MISSED_AFTER_MS,
  type PostDestinationState,
  type PostMediaKind,
  type PostShape,
} from "./post.types";

/** The pure rules of scheduling and showing a post (post-composer D1, D3, D4; spec R2, R4, R7, R8). */

/** One picture is a post, two to ten a carousel, one video a reel; anything else is no shape (R2). */
export function postShape(kinds: readonly PostMediaKind[]): PostShape {
  if (kinds.length === 1 && kinds[0] === POST_MEDIA_KIND.VIDEO) return POST_SHAPE.REEL;
  if (kinds.length > 0 && kinds.every((k) => k === POST_MEDIA_KIND.IMAGE)) return kinds.length === 1 ? POST_SHAPE.IMAGE : POST_SHAPE.CAROUSEL;
  return POST_SHAPE.MIXED;
}

/** Hashtags as typed (Q4): a # followed by letters, digits or underscores, in any script. */
export function countHashtags(caption: string): number {
  return caption.match(/#[\p{L}\p{N}_]+/gu)?.length ?? 0;
}

export function captionProblem(caption: string): string | null {
  if (caption.length > POST_CAPTION_MAX) return POST_COPY.captionTooLong;
  if (countHashtags(caption) > POST_HASHTAGS_MAX) return POST_COPY.tooManyHashtags;
  return null;
}

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/**
 * A picked time is in the future and at most 60 days ahead (Q5). The minute being picked is still
 * "the future" until it ends: a shop picking 6:00 pm at 6:00:30 pm means now, not a refusal.
 */
export function scheduleTimeProblem(at: Date, now: Date): string | null {
  if (at.getTime() + MINUTE_MS <= now.getTime()) return POST_COPY.timeInPast;
  if (at.getTime() > now.getTime() + POST_SCHEDULE_DAYS_MAX * DAY_MS) return POST_COPY.timeTooFar;
  return null;
}

/** Worst first: the post's line shows the first of these any destination is in (R8). */
const SEVERITY: readonly PostDestinationState[] = [
  POST_DESTINATION_STATE.FAILED,
  POST_DESTINATION_STATE.WAITING,
  POST_DESTINATION_STATE.CLAIMED,
  POST_DESTINATION_STATE.QUEUED,
  POST_DESTINATION_STATE.READY,
  POST_DESTINATION_STATE.PUBLISHED,
  POST_DESTINATION_STATE.SKIPPED,
  POST_DESTINATION_STATE.CANCELLED,
  POST_DESTINATION_STATE.DRAFT,
];

export function worstDestination(states: readonly PostDestinationState[]): PostDestinationState | null {
  return SEVERITY.find((s) => states.includes(s)) ?? null;
}

/**
 * A Status still Ready a day after its time reads "Not posted · was due <time>" (whatsapp-status-kit R6, D4):
 * derived from the time on every read, never written by a job, and still shareable.
 */
export function statusMissed(state: PostDestinationState, dueAt: Date | null, now: Date): boolean {
  if (state !== POST_DESTINATION_STATE.READY || !dueAt) return false;
  return now.getTime() - dueAt.getTime() >= STATUS_MISSED_AFTER_MS;
}
