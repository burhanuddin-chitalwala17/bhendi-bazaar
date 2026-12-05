import { CHANNEL_IMAGE_PROBLEM, imageMeetsChannel, type Channel } from "./channel-rules";

/** Whether a photograph is big enough for a channel, asked where an image is put to one (image-enhancement D7). */
export const channelFitService = {
  /** Unknown dimensions are not counted against it: the channel judges what we cannot measure. */
  tooSmall(image: { width: number | null; height: number | null }, channel: Channel): boolean {
    if (image.width === null || image.height === null) return false;
    return imageMeetsChannel({ width: image.width, height: image.height }, channel).missing.includes(CHANNEL_IMAGE_PROBLEM.TOO_SMALL);
  },
};
