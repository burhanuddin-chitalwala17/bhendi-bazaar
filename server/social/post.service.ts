import { MediaAssetKind, type Prisma } from "@prisma/client";
import { mediaAssetService } from "@server/catalog/media-asset.service";
import { productService } from "@server/catalog/product.service";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { fromIndiaMinute } from "@server/shared/india-time";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { prisma } from "@server/shared/prisma";
import type { PostDraftInput, PostDraftSaveInput, PostScheduleInput } from "@/lib/validation/schemas/post.schema";
import { prepareAfterSchedule } from "./after-schedule";
import { destinationPlug } from "./destinations";
import { publishDueSpec } from "./post-publish.job";
import { sweepAfter } from "./post-sweep";
import { captionProblem, postShape, scheduleTimeProblem } from "./post-rules";
import { postDestinationRepository } from "./post-destination.repository";
import { postRepository, type PostContent, type PostRow } from "./post.repository";
import { postsRead } from "./posts.read";
import {
  POST_COPY,
  POST_DESTINATION_KIND,
  POST_DESTINATION_STATE,
  POST_MEDIA_KIND,
  POST_SHAPE,
  POST_STATE,
  type PlatformPostDTO,
  type PostDestinationKind,
  type PostDestinationState,
  type PostDraftDTO,
  type PostMediaKind,
  type PostState,
} from "./post.types";

/** Drafts and autosave (social-selling/post-composer D1, D3; spec R1, R6, R10). */

function toDto(row: PostRow): PostDraftDTO {
  return {
    id: row.id,
    version: row.version,
    state: row.state as PostState,
    caption: row.caption,
    mediaIds: row.mediaIds,
    productIds: row.productIds,
    destinations: row.destinations.map((d) => d.kind as PostDestinationKind),
    fields: Object.fromEntries(row.destinations.map((d) => [d.kind, d.fields ?? {}])),
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** A post names only its own shop's library and products, never another's (R1, R6). */
async function assertOwned(orgId: string, content: PostContent): Promise<void> {
  const ready = await mediaAssetService.readyKindsInLibrary(orgId, content.mediaIds);
  if (ready.size !== new Set(content.mediaIds).size) {
    throw new DomainError(POST_COPY.mediaNotInLibrary, { field: "mediaIds" });
  }
  if (content.productIds.length === 0) return;
  const [names, outside] = await Promise.all([
    productService.namesByIds(content.productIds),
    productService.countOutsideOrg(content.productIds, orgId),
  ]);
  if (names.size !== content.productIds.length || outside > 0) {
    throw new DomainError(POST_COPY.productNotYours, { field: "productIds" });
  }
}

const contentOf = (input: PostDraftInput): PostContent => ({
  caption: input.caption,
  mediaIds: input.mediaIds,
  productIds: input.productIds,
});

type DestinationFields = Partial<Record<PostDestinationKind, Prisma.InputJsonValue>>;

/**
 * The fields the composer sent for its picked places, each parsed by that place's plug (instagram-publishing D5):
 * only what a plug's schema returns is stored. A kind not picked, or not sent, keeps what it had.
 */
function fieldsOf(input: PostDraftInput): DestinationFields {
  const out: DestinationFields = {};
  for (const kind of input.destinations) {
    const sent = input.fields?.[kind];
    if (sent === undefined) continue;
    const plug = destinationPlug(kind);
    if (!plug) throw new DomainError(POST_COPY.placeUnavailable, { field: "destinations" });
    const parsed = plug.fieldsSchema.safeParse(sent);
    if (!parsed.success) throw new DomainError(parsed.error.issues[0]?.message ?? POST_COPY.placeUnavailable, { field: "destinations" });
    out[kind] = parsed.data as Prisma.InputJsonValue;
  }
  return out;
}

/** A destination nothing has been tried on yet: schedule and cancel may move it (D3). */
const OPEN_DESTINATION: readonly PostDestinationState[] = [
  POST_DESTINATION_STATE.DRAFT,
  POST_DESTINATION_STATE.QUEUED,
  POST_DESTINATION_STATE.WAITING,
  // Held before any claim (D6, D8): nothing tried, so still the shop's to edit or cancel.
  POST_DESTINATION_STATE.HELD_PRICE,
  POST_DESTINATION_STATE.LATE,
];

async function assertNothingTried(postId: string, tx: Parameters<typeof postDestinationRepository.statesOf>[1]): Promise<void> {
  const states = await postDestinationRepository.statesOf(postId, tx);
  if (states.some((s) => !OPEN_DESTINATION.includes(s))) throw new ConflictError(POST_COPY.notEditable);
}

const mediaKind = (kind: MediaAssetKind | undefined): PostMediaKind =>
  kind === MediaAssetKind.IMAGE ? POST_MEDIA_KIND.IMAGE : kind === MediaAssetKind.VIDEO ? POST_MEDIA_KIND.VIDEO : POST_MEDIA_KIND.OTHER;

type DestinationPlan = { kind: PostDestinationKind; state: PostDestinationState; fields?: Prisma.InputJsonValue };

/**
 * Everything schedule checks before it writes (D3; R2, R4, R7, Q4, Q5, Q13): a picture and a place, the
 * caption's limits where a caption shows, the time, each destination's plug taking the shape and its own
 * fields, and whether its platform is connected. A refusal names the field to fix.
 */
async function planSchedule(orgId: string, stored: PostRow, input: PostScheduleInput, now: Date): Promise<{ at: Date; plan: DestinationPlan[] }> {
  const content = contentOf(input);
  if (content.mediaIds.length === 0) throw new DomainError(POST_COPY.noPicture, { field: "mediaIds" });
  if (input.destinations.length === 0) throw new DomainError(POST_COPY.noDestination, { field: "destinations" });
  await assertOwned(orgId, content);
  // A story shows no caption (ux.md), so only a place that shows one holds it to Instagram's limits.
  if (input.destinations.some((k) => k !== POST_DESTINATION_KIND.IG_STORY)) {
    const problem = captionProblem(content.caption);
    if (problem) throw new DomainError(problem, { field: "caption" });
  }
  let at = now;
  if (input.at) {
    const picked = fromIndiaMinute(input.at);
    const problem = scheduleTimeProblem(picked, now);
    if (problem) throw new DomainError(problem, { field: "at" });
    if (picked > now) at = picked;
  }
  const kinds = await mediaAssetService.readyKindsInLibrary(orgId, content.mediaIds);
  const mediaKinds = content.mediaIds.map((m) => mediaKind(kinds.get(m)));
  const shape = postShape(mediaKinds);
  const sent = fieldsOf(input);
  const storedFields = new Map(stored.destinations.map((d) => [d.kind, d.fields]));
  const plan: DestinationPlan[] = [];
  for (const kind of input.destinations) {
    const plug = destinationPlug(kind);
    if (!plug) throw new DomainError(POST_COPY.placeUnavailable, { field: "destinations" });
    if (!plug.accepts(shape)) {
      const mixed = shape === POST_SHAPE.MIXED && !mediaKinds.includes(POST_MEDIA_KIND.OTHER);
      throw new DomainError(mixed ? POST_COPY.mixedMedia : POST_COPY.notPostable, { field: "mediaIds" });
    }
    const fields = plug.fieldsSchema.safeParse(sent[kind] ?? storedFields.get(kind) ?? {});
    if (!fields.success) throw new DomainError(fields.error.issues[0]?.message ?? POST_COPY.placeUnavailable, { field: "destinations" });
    const waiting = await plug.connectionNeeded(orgId);
    plan.push({ kind, state: waiting ? POST_DESTINATION_STATE.WAITING : POST_DESTINATION_STATE.QUEUED, fields: sent[kind] });
  }
  return { at, plan };
}

async function read(orgId: string, id: string): Promise<PostDraftDTO> {
  const row = await postRepository.find(orgId, id);
  if (!row) throw new NotFoundError(POST_COPY.notFound);
  return toDto(row);
}

export const postService = {
  get: read,

  /** Which of the shop's posts a platform post is, and the products it names; null for one made in the platform's own app. */
  async byPlatformPost(orgId: string, platformId: string): Promise<{ id: string; productIds: string[] } | null> {
    return await postDestinationRepository.postByPlatformId(orgId, platformId);
  },

  /** What a comment thread shows of the post it is on (inbox-core Q29); null for one made in the platform's own app. */
  async onPlatform(orgId: string, platformId: string): Promise<PlatformPostDTO | null> {
    return await postsRead.onPlatform(orgId, platformId);
  },

  /** The products a shop posted most recently, newest first (product-answers D4). */
  async recentProductIds(orgId: string, posts: number): Promise<string[]> {
    return await postDestinationRepository.recentProductIds(orgId, posts);
  },

  async createDraft(orgId: string, userId: string, input: PostDraftInput): Promise<PostDraftDTO> {
    const content = contentOf(input);
    await assertOwned(orgId, content);
    const fields = fieldsOf(input);
    const { id } = await prisma.$transaction(async (tx) => {
      const created = await postRepository.createDraft(orgId, userId, content, tx);
      await postDestinationRepository.setDraftKinds(created.id, input.destinations, fields, tx);
      return created;
    });
    return await read(orgId, id);
  },

  /**
   * Autosave (D3): writes only at the version the composer saw. A miss is 409 and the composer
   * re-reads the newer draft; the destinations move in the same transaction, so they never disagree.
   */
  async saveDraft(orgId: string, id: string, input: PostDraftSaveInput): Promise<PostDraftDTO> {
    const content = contentOf(input);
    // A read, not a guard: a picture retired after it is a Stale state (ux.md), and schedule checks again (D7).
    await assertOwned(orgId, content);
    const fields = fieldsOf(input);
    const saved = await prisma.$transaction(async (tx) => {
      if (!(await postRepository.saveDraftIfVersion(orgId, id, input.version, content, tx))) return false;
      await postDestinationRepository.setDraftKinds(id, input.destinations, fields, tx);
      return true;
    });
    if (saved) return await read(orgId, id);
    const current = await read(orgId, id);
    throw new ConflictError(current.state === POST_STATE.DRAFT ? POST_COPY.stale : POST_COPY.notEditable);
  },

  /**
   * Duplicate (R10, Q7): a new draft with the same media, caption, products and destinations; never its
   * time. Not re-checked: a picture retired since shows as Stale in the composer (ux.md), to be replaced.
   */
  async duplicate(orgId: string, userId: string, id: string): Promise<PostDraftDTO> {
    const source = await postRepository.find(orgId, id);
    if (!source) throw new NotFoundError(POST_COPY.notFound);
    const content = { caption: source.caption, mediaIds: source.mediaIds, productIds: source.productIds };
    const { id: newId } = await prisma.$transaction(async (tx) => {
      const created = await postRepository.createDraft(orgId, userId, content, tx);
      await postDestinationRepository.copyAsDraft(created.id, source.destinations.map((d) => ({ kind: d.kind as PostDestinationKind, fields: d.fields })), tx);
      return created;
    });
    return await read(orgId, newId);
  },

  /**
   * Schedule, now or at a minute in IST (D3, Q13, Q16). Editing a scheduled post is scheduling it again
   * from the version the composer saw. In one transaction: the post's content, state and time, each
   * destination QUEUED (connected) or WAITING (not), the due job carrying the new version, and the
   * after-schedule hooks (comment-automations D2).
   */
  async schedule(orgId: string, id: string, input: PostScheduleInput, now: Date = new Date()): Promise<PostDraftDTO> {
    const stored = await postRepository.find(orgId, id);
    if (!stored) throw new NotFoundError(POST_COPY.notFound);
    // Stale first, so the composer re-reads rather than fixing a field on an old copy; the update re-checks.
    if (stored.version !== input.version) throw new ConflictError(POST_COPY.stale);
    const { at, plan } = await planSchedule(orgId, stored, input, now);
    const queued = plan.some((p) => p.state === POST_DESTINATION_STATE.QUEUED);
    // Nothing connected: kept under Saved with its time, published only when the shop releases it (Q13).
    const state = queued ? POST_STATE.SCHEDULED : POST_STATE.SAVED;
    const commentable = input.destinations.includes(POST_DESTINATION_KIND.IG_FEED);
    const afterSchedule = await prepareAfterSchedule({ orgId, postId: id, productIds: input.productIds, commentable });
    const scheduled = await prisma.$transaction(async (tx) => {
      if (!(await postRepository.scheduleIfVersion(orgId, id, input.version, contentOf(input), { state, scheduledAt: at }, tx))) return false;
      await assertNothingTried(id, tx);
      await postDestinationRepository.plan(id, plan, tx);
      if (queued) {
        await enqueue(tx, publishDueSpec, { postId: id, orgId, version: input.version + 1 }, { startAfter: at });
        await sweepAfter(tx, id, at, now);
      }
      for (const write of afterSchedule) await write(tx);
      return true;
    });
    if (scheduled) return await read(orgId, id);
    const current = await read(orgId, id);
    const open = current.state === POST_STATE.DRAFT || current.state === POST_STATE.SCHEDULED || current.state === POST_STATE.SAVED;
    throw new ConflictError(open ? POST_COPY.stale : POST_COPY.notEditable);
  },

  /** Cancel (R10, A4): kept as cancelled with who did it; refused once publishing has started. */
  async cancel(orgId: string, userId: string, id: string): Promise<PostDraftDTO> {
    const cancelled = await prisma.$transaction(async (tx) => {
      if (!(await postRepository.cancelIfOpen(orgId, id, userId, tx))) return false;
      await assertNothingTried(id, tx);
      await postDestinationRepository.cancelOpen(id, tx);
      return true;
    });
    const current = await read(orgId, id);
    if (cancelled || current.state === POST_STATE.CANCELLED) return current;
    throw new ConflictError(current.state === POST_STATE.DRAFT ? POST_COPY.notCancellable : POST_COPY.notEditable);
  },
};
