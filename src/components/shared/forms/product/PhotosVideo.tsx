"use client";

import { useVideoAdd } from "@/components/listing/video/useVideoAdd";
import { VideoLink } from "@/components/listing/video/VideoLink";
import { VIDEO_COPY } from "@/components/listing/video/video-copy";
import type { AssistFlow } from "./useAssistFlow";

/**
 * "Add a video instead" on the Photos and video step (video-input D1-D4, Q7): under the photo slots, beside today's "Add video"
 * for buyers. The draft is made through the assist flow's own `prepare`, as a spoken note's is.
 */
export function PhotosVideo({ assist, hasPhotos }: { assist: AssistFlow; hasPhotos: boolean }) {
  const add = useVideoAdd({
    orgId: assist.orgId,
    team: assist.team,
    online: assist.online,
    enabled: assist.enabled,
    productId: assist.productId,
    ensure: assist.prepare,
    usage: assist.usage,
    hasPhotos,
    wayOn: VIDEO_COPY.link.formWayOn,
  });
  // The photo slots sit just above, so "Add photos instead" only lets go of the line.
  return <VideoLink add={add} counts={assist.asking === 0} />;
}
