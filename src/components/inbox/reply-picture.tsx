"use client";

import Image from "next/image";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { MediaLibraryPicker } from "@/components/product/media-library-picker";
import type { MediaAssetDto } from "@server/catalog/media-library.types";
import { REPLY_COPY } from "./inbox-copy";
import type { useReplyBox } from "./useReplyBox";

const NOTHING: ReadonlySet<string> = new Set();

/** The box's 📷 (inbox-core ux "The reply box"; Q5): one ready picture from the shop's library. */
export function ReplyPicture({ orgId, box, children }: { orgId: string; box: ReturnType<typeof useReplyBox>["form"]; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<MediaAssetDto | null>(null);
  const mediaId = box.watch("mediaId");
  const pick = (asset: MediaAssetDto) => {
    box.setValue("mediaId", asset.id, { shouldValidate: false });
    setShown(asset);
    setOpen(false);
  };

  return (
    <>
      {mediaId && (
        <div className="flex items-center gap-2">
          <span className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-field bg-muted">
            {shown?.id === mediaId ? <Image src={shown.ref} alt={REPLY_COPY.picture} fill sizes="48px" className="object-cover" /> : <Icon name="photo" size="md" label={REPLY_COPY.picture} />}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={() => box.setValue("mediaId", undefined)}>
            <Icon name="close" size="sm" />
            {REPLY_COPY.removePicture}
          </Button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <Button type="button" variant="ghost" shape="icon" size="lg" aria-label={REPLY_COPY.addPicture} onClick={() => setOpen(true)}>
          <Icon name="camera" size="md" />
        </Button>
        {children}
      </div>
      <MediaLibraryPicker
        orgId={orgId}
        open={open}
        onOpenChange={setOpen}
        taken={shown && shown.id === mediaId ? new Set([shown.ref]) : NOTHING}
        onPick={pick}
        onUnpick={() => box.setValue("mediaId", undefined)}
        kinds={["IMAGE"]}
        title={REPLY_COPY.pickerTitle}
        description={REPLY_COPY.pickerDescription}
      />
    </>
  );
}
