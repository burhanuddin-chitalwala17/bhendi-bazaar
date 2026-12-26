"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { VIDEO_COPY } from "./video-copy";
import { LINE } from "./video-line";
import { VideoLineView } from "./VideoLineView";
import { VideoSheet } from "./VideoSheet";
import type { VideoAdd } from "./useVideoAdd";

interface Props {
  add: VideoAdd;
  /** Only a product not yet counted today says "It counts as one of today's 50" (D2). */
  counts: boolean;
  /** "Add photos instead": opens the chat's photo picker; the form's slots are already in view. */
  onAddPhotos?: () => void;
}

/**
 * "Add a video instead" (video-input D1), its refusal words, the sheet it opens, and the line that follows the video (D3, D4):
 * one place under the photo slots, in the chat's photo sheet and the form's Photos and video step alike.
 */
export function VideoLink({ add, counts, onAddPhotos }: Props) {
  if (!add.enabled) return null;
  const { line } = add;
  // The link stays while a read is being watched, so a tap says "still being read" (D1 Refused); it goes while the file is on its way.
  const idle = line.kind === LINE.NONE || line.kind === LINE.WATCHING || line.kind === LINE.READY;
  return (
    <div className="space-y-2" data-testid="video-link">
      {idle && (
        <Button type="button" variant="ghost" size="lg" className="h-auto min-h-11 justify-start gap-3 whitespace-normal px-2 py-2 text-left" onClick={add.tap}>
          <Icon name="video" />
          <span className="flex min-w-0 flex-col">
            <span className="text-small font-medium">{add.too ? VIDEO_COPY.link.too : VIDEO_COPY.link.first}</span>
            {!add.too && <span className="text-caption font-normal text-muted-foreground">{VIDEO_COPY.link.hint}</span>}
          </span>
        </Button>
      )}
      {add.notice && (
        <div role="status" className="space-y-2 rounded-field border border-border bg-muted/40 p-3">
          <p className="text-small text-foreground">{add.notice}</p>
          <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={add.dismissNotice}>{VIDEO_COPY.link.close}</Button>
        </div>
      )}
      <VideoLineView
        line={line}
        thumbnail={add.thumbnail}
        announceRead={add.announceRead}
        onCancel={() => void add.upload.cancel()}
        onTryAgain={add.lineTryAgain}
        onPickAnother={() => {
          add.dismiss();
          add.tap();
        }}
        onAddPhotos={() => {
          add.dismiss();
          onAddPhotos?.();
        }}
      />
      <VideoSheet add={add} counts={counts} />
    </div>
  );
}
