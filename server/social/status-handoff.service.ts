import { MediaAssetKind } from "@prisma/client";
import { mediaAssetService } from "@server/catalog/media-asset.service";
import { renditionUrl } from "@server/content/renditions.service";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { postDestinationRepository } from "./post-destination.repository";
import { postRepository } from "./post.repository";
import { statusMissed } from "./post-rules";
import {
  POST_COPY,
  POST_DESTINATION_KIND,
  POST_DESTINATION_STATE,
  STATUS_FILE_KIND,
  STATUS_SURFACE as SURFACE,
  type PostDestinationState,
  type StatusFileDTO,
  type StatusHandoffDTO,
  type StatusHandoffStateDTO,
} from "./post.types";


type Marked = typeof POST_DESTINATION_STATE.PUBLISHED | typeof POST_DESTINATION_STATE.SKIPPED;

/** The shop's word is the only signal: we cannot see WhatsApp (R5, Q4). */
async function mark(orgId: string, userId: string, postId: string, to: Marked, now: Date): Promise<StatusHandoffStateDTO> {
  const moved = await postDestinationRepository.markByHand(orgId, postId, POST_DESTINATION_KIND.WA_STATUS, to, userId, now);
  const current = await read(orgId, postId, now);
  // A repeated tap answers what the first one did.
  if (moved || current.state === to) return current;
  throw new ConflictError(POST_COPY.statusNotReady);
}

async function read(orgId: string, postId: string, now: Date): Promise<StatusHandoffStateDTO> {
  const row = await postDestinationRepository.findStatus(orgId, postId, POST_DESTINATION_KIND.WA_STATUS);
  if (!row) throw new NotFoundError(POST_COPY.notFound);
  const state = row.state as PostDestinationState;
  const dueAt = row.post.scheduledAt;
  return { postId, state, missed: statusMissed(state, dueAt, now), dueAt: dueAt?.toISOString() ?? null };
}

/**
 * Each picture's 9:16 rendition (D2, Q11), made at due time and asked for again here; made now if it was swept
 * since. A video goes as stored. An item deleted since its time is left out rather than failing the page.
 */
async function statusFiles(orgId: string, mediaIds: readonly string[]): Promise<StatusFileDTO[]> {
  const files: StatusFileDTO[] = [];
  for (const id of mediaIds) {
    let asset;
    try {
      ({ asset } = await mediaAssetService.assetDetail(orgId, id));
    } catch (error) {
      if (error instanceof NotFoundError) continue;
      throw error;
    }
    if (asset.kind === MediaAssetKind.VIDEO) {
      files.push({ assetId: asset.id, kind: STATUS_FILE_KIND.VIDEO, previewUrl: asset.poster });
      continue;
    }
    let made = await mediaAssetService.findRendition(id, SURFACE);
    if (!made) {
      await renditionUrl(orgId, id, SURFACE);
      made = await mediaAssetService.findRendition(id, SURFACE);
    }
    if (made) files.push({ assetId: made.id, kind: STATUS_FILE_KIND.PICTURE, previewUrl: made.ref });
  }
  return files;
}

export const statusHandoffService = {
  /** The handoff page: the Status, its caption and files, and every Status of the shop still Ready (D3). */
  async page(orgId: string, postId: string, now: Date = new Date()): Promise<StatusHandoffDTO> {
    const status = await read(orgId, postId, now);
    const post = await postRepository.find(orgId, postId);
    if (!post) throw new NotFoundError(POST_COPY.notFound);
    const [files, readyPostIds] = await Promise.all([
      status.state === POST_DESTINATION_STATE.READY ? statusFiles(orgId, post.mediaIds) : Promise.resolve([]),
      postDestinationRepository.readyStatusQueue(orgId, POST_DESTINATION_KIND.WA_STATUS),
    ]);
    return { status, caption: post.caption, files, readyPostIds };
  },

  read: (orgId: string, postId: string, now: Date = new Date()) => read(orgId, postId, now),

  /** "I've posted it" → Published, marked by this member. */
  markPosted: (orgId: string, userId: string, postId: string, now: Date = new Date()) =>
    mark(orgId, userId, postId, POST_DESTINATION_STATE.PUBLISHED, now),

  /** Mark as skipped → Skipped, kept with who said so. */
  markSkipped: (orgId: string, userId: string, postId: string, now: Date = new Date()) =>
    mark(orgId, userId, postId, POST_DESTINATION_STATE.SKIPPED, now),

  /** The bell's "still needs you?" for `post-due`, in one read (notifications-core Q10). */
  async stillDue(facts: ReadonlyArray<Record<string, string>>): Promise<boolean[]> {
    const ready = await postDestinationRepository.readyStatusPosts(
      facts.map((f) => f.postId ?? ""),
      POST_DESTINATION_KIND.WA_STATUS,
    );
    return facts.map((f) => ready.has(f.postId ?? ""));
  },
};
