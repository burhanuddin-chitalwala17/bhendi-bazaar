import { deleteObject } from "@server/content/private-media/private-object-store";
import { frameKeyFor, type VideoFrame } from "@server/content/video/video.types";

/** Delete a read's frames from the private store; false when any would not go, so the caller keeps its list and tries again later (D9). */
export async function removeFrames(readId: string, frames: readonly VideoFrame[]): Promise<boolean> {
  let all = true;
  for (const frame of frames) {
    try {
      await deleteObject(frameKeyFor(readId, frame.n));
    } catch (error) {
      all = false;
      console.error(`[video] could not delete a frame of ${readId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return all;
}
