"use client";

import { useCallback, useRef } from "react";
import { PANEL } from "./assist-panel";
import type { AssistFlow } from "./useAssistFlow";
import { appendWords } from "@/components/listing/voice/voice-text";
import { useUseVideo } from "@/components/listing/video/useUseVideo";
import { AFTER_USE, addedOnSale, afterUse, resultOfUse } from "@/components/listing/video/video-use";
import type { VideoUseBody } from "@/components/listing/video/videoApiClient";
import type { VideoReadDTO } from "@server/content/video/video.types";
import { PREPARED } from "./useSuggest";

/**
 * "Write it for me" on what was found in a video, on the form (video-input D5, D6, D7): save what is typed, use the read, adopt the
 * gallery and version the server moved, then show the suggestion the read already holds or write again naming the read. One job:
 * this surface's use; the card renders and `useUseVideo` makes the call.
 */
export function useFoundInForm(assist: AssistFlow, read: VideoReadDTO | null, onUsed: () => void) {
  const video = useUseVideo({ orgId: assist.orgId, team: assist.team, productId: assist.productId ?? "", onGallery: assist.onSale ? undefined : assist.adoptGallery });
  // The notes as typed now: the draft's save above can take a moment, and words typed meanwhile are the shop's too.
  const notesNow = useRef(assist.notes);
  notesNow.current = assist.notes;

  const write = useCallback(
    async (body: VideoUseBody) => {
      if (!read) return;
      const prepared = await assist.prepare();
      if (prepared.kind !== PREPARED.READY) return;
      const typed = notesNow.current;
      const used = await video.use(read.id, { ...body, notes: typed });
      if (!used) return;
      onUsed();
      if (used.onSale) assist.setMedia(addedOnSale(used, assist.media()));
      else if (used.gallery) assist.adoptGallery(used.gallery);
      if (read.numbers.length > 0) assist.giveVideoNumbers(read.numbers);
      const words = body.text ?? "";
      assist.setNotes(appendWords(typed, words));
      const mode = afterUse(used);
      assist.goTo("what");
      if (mode === AFTER_USE.SHOW) assist.adoptReply(resultOfUse(used, assist.photos().landed, assist.usage));
      // Written again from the ticked frames, the photos and all the words, naming the read so a removed photo charges nothing (Q13).
      else if (mode === AFTER_USE.WRITE_AGAIN) await assist.ask({ follow: read.id, notes: appendWords(typed, words) });
      else if (mode === AFTER_USE.PHOTOS_CHANGED) assist.show(PANEL.PHOTOS_CHANGED);
    },
    [assist, read, video, onUsed],
  );
  return { ...video, write };
}
