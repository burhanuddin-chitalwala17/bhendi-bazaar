"use client";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { StyledShotDialog } from "@/components/content/styled-shot-dialog";
import { LockedAction } from "@/components/subscriptions/locked-action";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { CAPTION_COPY } from "@server/content/caption.types";
import type { EnhancementDto } from "@server/content/enhancement.types";
import { POST_MEDIA_KIND, type PostDraftDTO, type PostMediaDTO } from "@server/social/post.types";
import { CAPTION_WRITER_COPY, COMPOSER_COPY } from "./social-copy";
import { useCaptionPrice } from "./useCaptionPrice";
import { useSocialPicture } from "./useSocialPicture";

type Flush = () => Promise<Pick<PostDraftDTO, "id"> | null>;

/** Make a picture beside Add pictures (ai-images/social-posts journey 1): Use this puts the picture in the strip. */
export function PostPictureMaker({ orgId, flush, full, onMade }: { orgId: string; flush: Flush; full: boolean; onMade: (media: PostMediaDTO) => void }) {
  const picture = useSocialPicture(orgId, flush);
  const made = (result: EnhancementDto) => {
    if (!result.resultAssetId) return;
    if (full) return void toast.info(COMPOSER_COPY.carouselFull);
    onMade({ id: result.resultAssetId, kind: POST_MEDIA_KIND.IMAGE, src: result.resultRef, missing: false, aiMade: true });
  };
  return (
    <>
      {/* The picture is Improve with AI's, so it is that feature's to lock (subscriptions/feature-access Q20). */}
      <LockedAction feature={FEATURE.IMAGE_ENHANCEMENT} label={COMPOSER_COPY.makePicture} variant="outline">
        <Button
          type="button"
          variant="outline"
          pending={picture.open.isLoading}
          // A full post has no room for the picture: say so before it is paid for (review).
          onClick={() => (full ? void toast.info(COMPOSER_COPY.carouselFull) : void picture.open.mutate().catch(() => undefined))}
        >
          <Icon name="enhance" className="mr-1" />
          {COMPOSER_COPY.makePicture}
        </Button>
      </LockedAction>
      <StyledShotDialog orgId={orgId} target={null} social={picture.presets} onUse={(_source, result) => made(result)} onClose={picture.close} />
    </>
  );
}

/** The composer's price-changed note (journey 5); hidden once the old price is gone from the caption. */
export function CaptionPriceNote({
  orgId,
  postId,
  caption,
  flush,
  adopt,
}: {
  orgId: string;
  postId: string | null;
  caption: string;
  flush: Flush;
  adopt: (saved: PostDraftDTO) => void;
}) {
  const { note, update } = useCaptionPrice(orgId, postId, flush, adopt);
  if (!note || !caption.includes(note.was)) return null;
  return (
    <div className="space-y-2 rounded-field bg-warning/10 p-3 text-small">
      <p>{CAPTION_WRITER_COPY.priceNote(note.was, note.now)}</p>
      {note.rewritable ? (
        <Button type="button" size="sm" pending={update.isLoading} onClick={() => void update.mutate().catch(() => undefined)}>
          {CAPTION_WRITER_COPY.updatePrice}
        </Button>
      ) : (
        <p className="font-semibold">{CAPTION_COPY.writeAgain}</p>
      )}
    </div>
  );
}
