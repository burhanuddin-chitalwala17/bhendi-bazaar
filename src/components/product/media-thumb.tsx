import NextImage from "next/image";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { youtubePosterUrl, type ProductMediaInput } from "@server/catalog/media";
import { MEDIA_COPY } from "./media-copy";

/**
 * The 64px thumbnail, a tap target that opens the full view: a just-uploaded photo from the file
 * still in the page, else the stored copy. A hosted video shows its poster once the worker has
 * made one, and a film mark until then.
 */
export function MediaThumb({
  item,
  preview,
  poster = null,
  onView,
}: {
  item: ProductMediaInput;
  preview: string | null;
  poster?: string | null;
  /** Opens the gallery's full view on this item. */
  onView?: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onView}
      aria-label={item.kind === "IMAGE" ? MEDIA_COPY.manager.viewFullImage : MEDIA_COPY.manager.viewFullVideo}
      className="relative size-16 shrink-0 overflow-hidden rounded-field bg-muted p-0"
    >
      <ThumbPicture item={item} preview={preview} poster={poster} />
    </Button>
  );
}

function ThumbPicture({ item, preview, poster }: { item: ProductMediaInput; preview: string | null; poster: string | null }) {
  if (item.kind === "VIDEO") {
    return (
      <>
        {poster && <NextImage src={poster} alt="" fill sizes="64px" className="object-cover" />}
        <span className="absolute inset-0 flex items-center justify-center bg-scrim/40 text-hero-foreground">
          <Icon name="video" size="md" />
        </span>
      </>
    );
  }
  if (item.kind === "YOUTUBE") {
    return (
      <>
        <NextImage src={youtubePosterUrl(item.ref)} alt="" fill sizes="64px" unoptimized className="object-cover" />
        <span className="absolute inset-0 flex items-center justify-center bg-scrim/40 text-hero-foreground">
          <Icon name="youtube" size="md" />
        </span>
      </>
    );
  }
  // Contained, not covered: this thumbnail is the org member's proof of what was stored, and a
  // square box that centre-crops a tall photo is how "use as is" came to look like a crop.
  return preview ? (
    /* Just uploaded, so the file is still in the page — fetching the stored copy back
       would be egress for nothing (ADR-0026). */
    // eslint-disable-next-line @next/next/no-img-element
    <img src={preview} alt="" className="size-full object-contain" />
  ) : (
    <NextImage src={item.ref} alt="" fill sizes="64px" className="object-contain" />
  );
}
