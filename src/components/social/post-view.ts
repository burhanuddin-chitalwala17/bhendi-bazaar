import type { StatusTone } from "@/components/shared/badges/StatusBadge";
import { formatCount, formatDate } from "@/lib/format";
import { countHashtags, postShape, scheduleTimeProblem } from "@server/social/post-rules";
import {
  POST_CAPTION_MAX,
  POST_COPY,
  POST_DESTINATION_KIND,
  POST_DESTINATION_STATE,
  POST_HASHTAGS_MAX,
  POST_PUBLISH_ATTEMPTS_MAX,
  POST_SHAPE,
  RELEASABLE_STATES,
  REPUBLISHABLE_STATES,
  POST_STATE,
  type PostDestinationDTO,
  type PostDraftDTO,
  type PostDestinationKind,
  type PostMediaDTO,
  type PostShape,
} from "@server/social/post.types";
import { COMPOSER_COPY, DESTINATION_COPY, PLACE_COPY, POSTS_COPY, WHEN_COPY } from "./social-copy";

/** The Posts page's and the composer's pure rules (post-composer U4): badges, times in IST, shape, limits. */

const IST_OFFSET_MS = 330 * 60_000;
const LOCALE = "en-IN";
const ZONE = "Asia/Kolkata";

/** "2026-11-28T18:00", the minute the schedule and release routes take (Q5), from an instant. */
export function indiaMinute(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, 16);
}

/** The instant an IST minute names; India keeps one offset all year. */
export function fromMinute(minute: string): Date {
  return new Date(Date.parse(`${minute}:00.000Z`) - IST_OFFSET_MS);
}

/** "Fri 28 Nov, 6:00 pm" (ux.md "When"). */
export function whenWords(at: Date | string): string {
  const date = typeof at === "string" ? new Date(at) : at;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat(LOCALE, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: ZONE })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.weekday} ${parts.day} ${parts.month}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toLowerCase()}`;
}

/** "27 Nov". */
export function dayWords(at: Date | string): string {
  return formatDate(at, { day: "numeric", month: "short" });
}

export interface WhenChip {
  key: "now" | "today6" | "tomorrow10";
  label: string;
  /** The IST minute; null is now. */
  at: string | null;
}

/** Now · Today 6 pm (while it is still ahead) · Tomorrow 10 am (ux.md "When"). */
export function whenChips(now: Date, withNow = true): WhenChip[] {
  const today = indiaMinute(now).slice(0, 10);
  const tomorrow = indiaMinute(new Date(now.getTime() + 24 * 60 * 60_000)).slice(0, 10);
  const chips: WhenChip[] = withNow ? [{ key: "now", label: WHEN_COPY.now, at: null }] : [];
  const sixToday = `${today}T18:00`;
  if (fromMinute(sixToday) > now) chips.push({ key: "today6", label: WHEN_COPY.today6, at: sixToday });
  chips.push({ key: "tomorrow10", label: WHEN_COPY.tomorrow10, at: `${tomorrow}T10:00` });
  return chips;
}

/** The refusals schedule gives (Q5), said before the tap reaches the server. */
export function timeProblem(minute: string, now: Date): string | null {
  const at = fromMinute(minute);
  return Number.isNaN(at.getTime()) ? POST_COPY.timeInPast : scheduleTimeProblem(at, now);
}

/** The counter shows from 80% of either limit (ux.md "Caption"). */
export function captionCounter(caption: string): string | null {
  const chars = caption.length;
  const tags = countHashtags(caption);
  if (chars < POST_CAPTION_MAX * 0.8 && tags < POST_HASHTAGS_MAX * 0.8) return null;
  return COMPOSER_COPY.counter(formatCount(chars), formatCount(POST_CAPTION_MAX), tags, POST_HASHTAGS_MAX);
}

/** What the strip will be (spec R2): derived, never asked. */
export function shapeOf(media: readonly PostMediaDTO[]): PostShape | null {
  return media.length === 0 ? null : postShape(media.map((m) => m.kind));
}

export function shapeLine(media: readonly PostMediaDTO[]): string | null {
  const shape = shapeOf(media);
  if (shape === POST_SHAPE.IMAGE) return COMPOSER_COPY.shape.IMAGE;
  if (shape === POST_SHAPE.REEL) return COMPOSER_COPY.shape.REEL;
  if (shape === POST_SHAPE.CAROUSEL) return COMPOSER_COPY.shape.CAROUSEL(media.length);
  if (shape === POST_SHAPE.MIXED) return POST_COPY.mixedMedia;
  return null;
}

const platformOf = (kind: PostDestinationKind) => PLACE_COPY[kind].platform;

/** A destination's one word and tone (ux.md); a QUEUED one already tried is Retrying, shown as Publishing. */
export function destinationBadge(d: Pick<PostDestinationDTO, "kind" | "state">): { label: string; tone: StatusTone; dot: boolean } {
  switch (d.state) {
    case POST_DESTINATION_STATE.WAITING:
      return { label: DESTINATION_COPY.waiting(platformOf(d.kind)), tone: "warning", dot: false };
    case POST_DESTINATION_STATE.QUEUED:
      return { label: DESTINATION_COPY.scheduled, tone: "info", dot: true };
    case POST_DESTINATION_STATE.CLAIMED:
      return { label: DESTINATION_COPY.publishing, tone: "info", dot: true };
    case POST_DESTINATION_STATE.PUBLISHED:
      return { label: DESTINATION_COPY.published, tone: "success", dot: true };
    case POST_DESTINATION_STATE.READY:
      return { label: DESTINATION_COPY.ready, tone: "warning", dot: true };
    case POST_DESTINATION_STATE.FAILED:
      return { label: DESTINATION_COPY.failed, tone: "destructive", dot: true };
    case POST_DESTINATION_STATE.HELD_PRICE:
      return { label: DESTINATION_COPY.checkPrice, tone: "warning", dot: false };
    case POST_DESTINATION_STATE.LATE:
      return { label: DESTINATION_COPY.held, tone: "warning", dot: false };
    case POST_DESTINATION_STATE.SKIPPED:
      return { label: DESTINATION_COPY.skipped, tone: "neutral", dot: false };
    case POST_DESTINATION_STATE.CANCELLED:
      return { label: DESTINATION_COPY.cancelled, tone: "neutral", dot: false };
    default:
      return { label: DESTINATION_COPY.draft, tone: "neutral", dot: false };
  }
}

/** Retrying: queued again after a temporary failure (ux.md), so it reads as Publishing. */
export function isRetrying(d: Pick<PostDestinationDTO, "state" | "attempts">): boolean {
  return d.state === POST_DESTINATION_STATE.QUEUED && d.attempts > 0;
}

export function rowBadge(d: PostDestinationDTO) {
  return isRetrying(d) ? { label: DESTINATION_COPY.publishing, tone: "info" as const, dot: true } : destinationBadge(d);
}

export interface LineFacts {
  scheduledAt: string | null;
  now: Date;
  /** A Status past its day (whatsapp-status-kit R6). */
  missed?: boolean;
  priceLine?: string | null;
  cancelledBy?: string | null;
  cancelledOn?: string | null;
}

/** The line under a destination's badge (ux.md "A destination on the post detail"). */
export function destinationLine(d: PostDestinationDTO, facts: LineFacts): string | null {
  const platform = platformOf(d.kind);
  const when = facts.scheduledAt ? whenWords(facts.scheduledAt) : null;
  if (isRetrying(d)) return DESTINATION_COPY.retryingLine(platform, d.attempts, POST_PUBLISH_ATTEMPTS_MAX - 1);
  switch (d.state) {
    case POST_DESTINATION_STATE.WAITING:
      return `${DESTINATION_COPY.waitingLine(platform)}${when ? ` (${DESTINATION_COPY.keptTime(when)})` : ""}`;
    case POST_DESTINATION_STATE.QUEUED:
      return when;
    case POST_DESTINATION_STATE.CLAIMED:
      return DESTINATION_COPY.publishingLine(platform);
    case POST_DESTINATION_STATE.PUBLISHED:
      return d.publishedAt ? DESTINATION_COPY.publishedLine(whenWords(d.publishedAt)) : null;
    case POST_DESTINATION_STATE.READY:
      return facts.missed && when ? DESTINATION_COPY.notPosted(when) : DESTINATION_COPY.dueNow;
    case POST_DESTINATION_STATE.FAILED:
      return d.errorText;
    case POST_DESTINATION_STATE.HELD_PRICE:
      return facts.priceLine ?? DESTINATION_COPY.priceLineGeneric;
    case POST_DESTINATION_STATE.LATE:
      return when ? DESTINATION_COPY.lateLine(when) : null;
    case POST_DESTINATION_STATE.SKIPPED:
      return DESTINATION_COPY.skippedLine;
    case POST_DESTINATION_STATE.CANCELLED:
      return facts.cancelledOn ? DESTINATION_COPY.cancelledLine(facts.cancelledBy ?? null, dayWords(facts.cancelledOn)) : null;
    default:
      return null;
  }
}

/** What a row's Post now / Schedule may release: the waiting or late places whose platform is connected (Q13, Q21). */
export function releasableIds(destinations: readonly PostDestinationDTO[], connected: Record<PostDestinationKind, boolean>): string[] {
  return destinations
    .filter((d) => d.state !== POST_DESTINATION_STATE.HELD_PRICE && RELEASABLE_STATES.includes(d.state) && connected[d.kind])
    .map((d) => d.id);
}

/** The platforms a post still waits on, by name, once each (Saved tab, composer's "waits" line). */
export function waitingPlatforms(kinds: readonly PostDestinationKind[], connected: Record<PostDestinationKind, boolean>): string[] {
  return [...new Set(kinds.filter((k) => !connected[k]).map(platformOf))];
}

export const isRepublishable = (d: PostDestinationDTO) => REPUBLISHABLE_STATES.includes(d.state);

/** "1 of 2 failed" on a row (spec R8). */
export function failedLine(failed: number, of: number): string | null {
  return failed > 0 && of > 1 ? POSTS_COPY.oneOfFailed(failed, of) : null;
}

/** The first ticks on a new post: the last post's places, else Instagram post and Status, never a story (ux.md First use). */
export function firstPlaces(last: readonly PostDestinationKind[]): PostDestinationKind[] {
  return last.length > 0 ? [...last] : [POST_DESTINATION_KIND.IG_FEED, POST_DESTINATION_KIND.WA_STATUS];
}

/** "Draft saved · 4 min ago" (ux-patterns §5). */
export function savedAgo(savedAt: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - new Date(savedAt).getTime()) / 60_000);
  return COMPOSER_COPY.draftSaved(minutes < 1 ? COMPOSER_COPY.justNow : COMPOSER_COPY.minutesAgo(minutes));
}

/**
 * Editable and cancellable while every place is untried and the post is Scheduled or Saved (D3, R10, Q20); a draft is
 * the composer's own.
 */
export function isEditable(post: Pick<PostDraftDTO, "state">, destinations: readonly Pick<PostDestinationDTO, "state" | "attempts">[]): boolean {
  const untried = destinations.every((d) => (UNTRIED as readonly string[]).includes(d.state) && d.attempts === 0);
  return untried && (post.state === POST_STATE.SCHEDULED || post.state === POST_STATE.SAVED);
}

const UNTRIED = [POST_DESTINATION_STATE.DRAFT, POST_DESTINATION_STATE.QUEUED, ...RELEASABLE_STATES];

/** Publish now on a failed place is offered only where the release route takes it (Q22): a done or saved post. */
export const republishableFrom = (state: PostDraftDTO["state"]) => state === POST_STATE.DONE || state === POST_STATE.SAVED;
