"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { CAPTION_COPY, CAPTION_LANGUAGES, type CaptionLanguage } from "@server/content/caption.types";
import type { PostDraftDTO } from "@server/social/post.types";
import { placeCaption, type CaptionPlacement } from "./caption-view";
import { CAPTION_WRITER_COPY as C } from "./social-copy";
import { useCaptionWriter } from "./useCaptionWriter";

interface CaptionWriterProps {
  orgId: string;
  flush: () => Promise<Pick<PostDraftDTO, "id"> | null>;
  hasProducts: boolean;
  caption: string;
  onCaption: (caption: string) => void;
  /** Drafting shows a shimmer in place of the caption box (ux.md Loading). */
  onWriting: (writing: boolean) => void;
}

/**
 * Write a caption, above the composer's caption (ai-images/social-posts journey 4): the language chips appear after
 * the first tap and are remembered; a caption the shop wrote is replaced only through the sheet.
 */
export function CaptionWriter({ orgId, flush, hasProducts, caption, onCaption, onWriting }: CaptionWriterProps) {
  const { language, choose, write, failed } = useCaptionWriter(orgId, flush);
  const [asked, setAsked] = useState(false);
  const [needsProduct, setNeedsProduct] = useState(false);
  const [drafted, setDrafted] = useState(false);
  const [pending, setPending] = useState<string | null>(null);

  async function run(lang: CaptionLanguage) {
    onWriting(true);
    try {
      const draft = await write.mutate(lang);
      setDrafted(true);
      const placed = placeCaption(caption, draft);
      if (placed.ask) setPending(draft);
      else onCaption(placed.caption);
    } catch {
      // The retry line under the button says it (useCaptionWriter).
    } finally {
      onWriting(false);
    }
  }

  function tap() {
    if (!hasProducts) return setNeedsProduct(true);
    setNeedsProduct(false);
    setAsked(true);
    if (language) void run(language);
  }

  const place = (placement: CaptionPlacement) => {
    if (pending !== null) onCaption(placeCaption(caption, pending, placement).caption);
    setPending(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
        <HandoffSheet
          open={pending !== null}
          onOpenChange={(open) => !open && setPending(null)}
          wide={HANDOFF_WIDE.POPOVER}
          title={C.replaceTitle}
          closeLabel={C.keepCaption}
          trigger={
            <Button type="button" variant="outline" size="sm" className="self-start" pending={write.isLoading} onClick={tap}>
              <Icon name="enhance" className="mr-1" />
              {write.isLoading ? C.writing : drafted ? C.writeAgain : C.write}
            </Button>
          }
        >
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => place("below")}>
              {C.addBelow}
            </Button>
            <Button type="button" onClick={() => place("replace")}>
              {C.replace}
            </Button>
          </div>
        </HandoffSheet>
        {asked && (
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={C.languages}>
            {CAPTION_LANGUAGES.map((lang) => (
              <Button
                key={lang}
                type="button"
                size="sm"
                variant={language === lang ? "default" : "outline"}
                role="radio"
                aria-checked={language === lang}
                onClick={() => {
                  const first = language === null;
                  choose(lang);
                  // The first choice writes; later ones only change what the next tap writes in.
                  if (first) void run(lang);
                }}
              >
                {C.language[lang]}
              </Button>
            ))}
          </div>
        )}
      </div>
      {needsProduct && <p className="text-small text-muted-foreground">{CAPTION_COPY.needsProduct}</p>}
      {failed && !write.isLoading && <p className="text-small text-destructive">{failed}</p>}
    </div>
  );
}
