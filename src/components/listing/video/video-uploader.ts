import { VIDEO_MAX_PARTS } from "@server/content/video/video.constants";
import type { VideoPartLinksDTO } from "@server/content/video/video.types";

/** Three tries a part, each after a longer wait (video-input D3), as a batch photo's. */
export const PART_RETRY_DELAYS_MS = [1_000, 3_000, 9_000] as const;

/** What the sender needs of the world, so the whole trip is one function a test drives without a network or a phone. */
export interface PartDeps {
  /** A signed link for one part, and what the store already holds (`parts`). */
  links(partNumber: number): Promise<VideoPartLinksDTO>;
  /** The part's own bytes to its link. Rejects when the store does not take them. */
  put(url: string, bytes: Blob): Promise<void>;
  online(): boolean;
  waitOnline(): Promise<void>;
  sleep(ms: number): Promise<void>;
  cancelled(): boolean;
  /** Bytes the store holds so far, after each part. */
  onProgress(sent: number, total: number): void;
  /** The connection is gone and the sender is waiting for it, or is back. */
  onPaused(paused: boolean): void;
}

export const SENT = { DONE: "done", CANCELLED: "cancelled", FAILED: "failed", /** The server will not take the parts any more: trying again cannot help. */ REFUSED: "refused" } as const;
export type SentResult = (typeof SENT)[keyof typeof SENT];

/** Part `n` (from 1) of a file of `total` bytes cut in `partBytes`: the last is the shorter. */
export const partSize = (n: number, total: number, partBytes: number) => Math.min(partBytes, total - (n - 1) * partBytes);

/**
 * Sends a video's parts in order, one at a time (R2 wants every part but the last the same size). A part the store already holds
 * at its full size is not sent again, so a reopened app resumes; an upload the bucket threw away (`restarted`) starts from the first
 * part. A failure while the connection is gone does not use a try: the sender waits for the connection instead (D3).
 */
export async function sendParts(file: Blob, partBytes: number, deps: PartDeps, delays: readonly number[] = PART_RETRY_DELAYS_MS): Promise<SentResult> {
  const total = file.size;
  const count = Math.ceil(total / partBytes);
  if (count < 1 || count > VIDEO_MAX_PARTS) return SENT.FAILED;
  const held = new Map<number, number>();
  const heldBytes = () => [...held.values()].reduce((sum, size) => sum + size, 0);
  let n = 1;
  let restarts = 0;
  while (n <= count) {
    if (deps.cancelled()) return SENT.CANCELLED;
    let tries = 0;
    for (;;) {
      if (deps.cancelled()) return SENT.CANCELLED;
      if (!deps.online()) {
        deps.onPaused(true);
        await deps.waitOnline();
        deps.onPaused(false);
        continue;
      }
      try {
        const { links, received, restarted } = await deps.links(n);
        if (restarted) {
          if (++restarts > delays.length) return SENT.FAILED;
          held.clear();
          // Everything sent before is gone: begin again from the first part.
          if (n > 1) {
            n = 1;
            break;
          }
        }
        for (const part of received) held.set(part.partNumber, part.size);
        const size = partSize(n, total, partBytes);
        if (held.get(n) !== size) {
          const link = links.find((candidate) => candidate.partNumber === n);
          if (!link) throw new Error("no link for the part");
          await deps.put(link.url, file.slice((n - 1) * partBytes, (n - 1) * partBytes + size));
          held.set(n, size);
        }
        deps.onProgress(heldBytes(), total);
        n += 1;
        break;
      } catch (error) {
        if (deps.cancelled()) return SENT.CANCELLED;
        if (!deps.online()) continue;
        // The read is no longer waiting for parts: trying again cannot help.
        if (typeof (error as { status?: unknown })?.status === "number" && [404, 409, 410, 422].includes((error as { status: number }).status)) return SENT.REFUSED;
        if (tries >= delays.length) return SENT.FAILED;
        await deps.sleep(delays[tries]!);
        tries += 1;
      }
    }
  }
  return SENT.DONE;
}
