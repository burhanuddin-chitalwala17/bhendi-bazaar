"use client";

import { useVideoAdd } from "@/components/listing/video/useVideoAdd";
import { VideoLink } from "@/components/listing/video/VideoLink";
import { WhatWeFound } from "@/components/listing/video/WhatWeFound";
import { VIDEO_COPY } from "@/components/listing/video/video-copy";
import type { AssistFlow } from "./useAssistFlow";
import { useFoundInForm } from "./useFoundInForm";

/**
 * "Add a video instead" on the Photos and video step (video-input D1-D5, Q7): under the photo slots, beside today's "Add video"
 * for buyers. The draft is made through the assist flow's own `prepare`, as a spoken note's is; what was found shows here, where the
 * link was, and its ticked frames fill the slots above.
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
    // On a product on sale the gallery only Save changes (null): nothing to adopt there.
    onGallery: assist.onSale ? undefined : assist.adoptGallery,
  });
  const found = useFoundInForm(assist, add.found, add.used);
  // The photo slots sit just above, so "Add photos instead" only lets go of the line.
  return (
    <>
      <VideoLink add={add} counts={assist.asking === 0} />
      {add.found && (
        <WhatWeFound
          read={add.found}
          galleryCount={assist.media().length}
          notes={assist.notes}
          busy={found.busy}
          problem={found.state}
          onWrite={(body) => void found.write(body)}
          onLeave={add.used}
        />
      )}
    </>
  );
}
