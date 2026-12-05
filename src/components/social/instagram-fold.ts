import {
  IG_ASPECT,
  IG_COLLABORATOR_LIMIT,
  type IgAspect,
  type IgUserTagDTO,
  type InstagramFieldsDTO,
} from "@server/channels/instagram-fields.types";
import { POST_DESTINATION_KIND, POST_MEDIA_KIND, type PostDestinationKind, type PostMediaDTO } from "@server/social/post.types";
import { INSTAGRAM_FOLD_COPY as COPY } from "./social-copy";

export { IG_ASPECT, type IgAspect };

/** Pure rules of the "More for Instagram" fold (instagram-publishing ux.md, D5): what it shows and refuses. */

const HANDLE = /^[A-Za-z0-9._]{1,30}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** What the server stored, with every default the plug's schema gives, so a never-opened fold reads empty. */
export function igFieldsOf(raw: unknown): InstagramFieldsDTO {
  const r = isRecord(raw) ? raw : {};
  const aspect: IgAspect = r.aspect === IG_ASPECT.PORTRAIT ? IG_ASPECT.PORTRAIT : IG_ASPECT.SQUARE;
  return {
    aspect,
    userTags: Array.isArray(r.userTags) ? (r.userTags as IgUserTagDTO[]) : [],
    collaborators: Array.isArray(r.collaborators) ? (r.collaborators as string[]) : [],
    locationId: typeof r.locationId === "string" ? r.locationId : null,
    locationName: typeof r.locationName === "string" ? r.locationName : null,
  };
}

/** A username as typed, without its @; null when Instagram could not have it. */
export function handleOf(typed: string): string | null {
  const h = typed.trim().replace(/^@/, "");
  return HANDLE.test(h) ? h : null;
}

/** The folded line: "2 tagged · 1 collaborator · Mumbai", or the first-use hint when nothing is set. */
export function foldSummary(f: InstagramFieldsDTO): string {
  const parts = [
    f.userTags.length > 0 ? COPY.tagged(f.userTags.length) : null,
    f.collaborators.length > 0 ? COPY.collaborator(f.collaborators.length) : null,
    f.locationName,
  ].filter((p): p is string => Boolean(p));
  return parts.length > 0 ? parts.join(" · ") : COPY.firstUse;
}

/** Instagram takes people tags on pictures, never on a reel (one video). */
export const tagsAllowed = (media: readonly PostMediaDTO[]): boolean =>
  !(media.length === 1 && media[0]?.kind === POST_MEDIA_KIND.VIDEO);

export type FieldChange = { fields: InstagramFieldsDTO } | { problem: string };

export function addCollaborator(f: InstagramFieldsDTO, typed: string): FieldChange {
  const handle = handleOf(typed);
  if (!handle) return { problem: COPY.badHandle };
  if (f.collaborators.some((c) => c.toLowerCase() === handle.toLowerCase())) return { fields: f };
  if (f.collaborators.length >= IG_COLLABORATOR_LIMIT) return { problem: COPY.collaboratorsMax };
  return { fields: { ...f, collaborators: [...f.collaborators, handle] } };
}

export function addTag(f: InstagramFieldsDTO, tag: { image: number; typed: string; x: number; y: number }): FieldChange {
  const handle = handleOf(tag.typed);
  if (!handle) return { problem: COPY.badHandle };
  const clamp = (n: number) => Math.min(1, Math.max(0, Math.round(n * 1000) / 1000));
  return { fields: { ...f, userTags: [...f.userTags, { image: tag.image, handle, x: clamp(tag.x), y: clamp(tag.y) }] } };
}

/**
 * The fields to send for a place, fitted to the post as it is now: tags only on pictures it still has and
 * never on a reel; a story without collaborators or a location (decisions Q16), so schedule is not refused for them.
 */
export function fieldsToSend(kind: PostDestinationKind, f: InstagramFieldsDTO, media: readonly PostMediaDTO[]): InstagramFieldsDTO {
  const userTags = tagsAllowed(media) ? f.userTags.filter((t) => t.image < media.length) : [];
  if (kind === POST_DESTINATION_KIND.IG_STORY) return { ...f, userTags: userTags.filter((t) => t.image === 0), collaborators: [], locationId: null, locationName: null };
  return { ...f, userTags };
}

/** The note above the action bar (journey 3, Q10): an Instagram place picked and an AI-made picture in the post. */
export function aiNote(media: readonly PostMediaDTO[], destinations: readonly PostDestinationKind[]): string | null {
  const toInstagram = destinations.some((k) => k === POST_DESTINATION_KIND.IG_FEED || k === POST_DESTINATION_KIND.IG_STORY);
  return toInstagram && media.some((m) => m.aiMade && !m.missing) ? COPY.aiNote : null;
}
