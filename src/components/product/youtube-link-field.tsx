"use client";

import { useId, useState, type Ref } from "react";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MEDIA_COPY } from "./media-copy";

interface YouTubeLinkFieldProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Adds the pasted link; true when it went in, so the field empties. */
  onAdd: (link: string) => boolean;
  inputRef: Ref<HTMLInputElement>;
  /** One line under the paste box, when the form also offers a video to be read (video-input D1). */
  hint?: string;
}

/**
 * Where a YouTube link is pasted, folded away until asked for: most products have no YouTube
 * video, so the field would otherwise sit open on every editor. The Add sheet's "Add YouTube
 * link" opens it too, through `open`.
 */
export function YouTubeLinkField({ open, onOpenChange, onAdd, inputRef, hint }: YouTubeLinkFieldProps) {
  const [draft, setDraft] = useState("");
  const panelId = useId();
  const hintId = useId();
  const titleId = useId();
  const copy = MEDIA_COPY.manager;

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="ghost"
        size="lg"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-labelledby={titleId}
        aria-describedby={hintId}
        onClick={() => onOpenChange(!open)}
        className="h-auto justify-start gap-3 whitespace-normal px-2 py-2 text-left"
      >
        <Icon name="youtube" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span id={titleId} className="text-small font-medium">{copy.youtubeToggle}</span>
          <span id={hintId} className="text-caption font-normal text-muted-foreground">{copy.youtubeToggleHint}</span>
        </span>
        <Icon name={open ? "collapse" : "expand"} />
      </Button>

      {open && (
        <div id={panelId} className="flex flex-col gap-2 sm:flex-row">
          <Input
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={copy.youtubePlaceholder}
            aria-label={copy.youtubeLabel}
            className="h-10"
          />
          <Button type="button" variant="outline" size="lg" onClick={() => onAdd(draft) && setDraft("")}>
            <Icon name="youtube" /> {copy.addVideo}
          </Button>
        </div>
      )}
      {hint && <p className="text-caption text-muted-foreground">{hint}</p>}
    </div>
  );
}
