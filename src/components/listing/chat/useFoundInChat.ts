"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PANEL } from "@/components/shared/forms/product/assist-panel";
import { appendWords } from "@/components/listing/voice/voice-text";
import { useUseVideo } from "@/components/listing/video/useUseVideo";
import { AFTER_USE, afterUse, resultOfUse } from "@/components/listing/video/video-use";
import type { VideoUseBody } from "@/components/listing/video/videoApiClient";
import type { ChatReadNumberDTO } from "@server/listing/chat/chat.types";
import type { HeardNumber } from "@server/content/voice/voice.types";
import type { VideoReadDTO } from "@server/content/video/video.types";
import type { ChatScreenState } from "./useChatScreen";

/** A number heard in a video's words, as the chat's own read shapes it for the numbers card (listing-chat C5). */
const asRead = (numbers: readonly HeardNumber[]): { numbers: ChatReadNumberDTO[]; perSet: { count: number } | null } => ({
  numbers: numbers.flatMap((n) => (Number.isFinite(Number(n.amount)) ? [{ kind: n.kind, amount: Number(n.amount), unit: n.unit }] : [])),
  perSet: (() => {
    const set = numbers.find((n) => n.kind === "price" && n.perSet !== null && n.perSet >= 2)?.perSet;
    return set ? { count: set } : null;
  })(),
});

/**
 * "Write it for me" on what was found in a video, in the chat (video-input D5, D6, D7): use the read, adopt the gallery the server
 * moved, show the suggestion the read holds or write again naming the read, and hand the numbers heard to the numbers card when its
 * turn comes. One job: this surface's use; the card renders and `useUseVideo` makes the call.
 */
export function useFoundInChat(screen: ChatScreenState, read: VideoReadDTO | null, onUsed: () => void) {
  const { suggest, photos, draft } = screen;
  const video = useUseVideo({ orgId: screen.orgId, team: false, productId: draft.productId ?? "", onGallery: screen.onSale ? undefined : photos.adoptGallery });
  // The notes as typed now, after the photo save has landed: words typed meanwhile are the shop's too.
  const notesNow = useRef(suggest.notes);
  notesNow.current = suggest.notes;
  /** Numbers heard wait here until the numbers card is open: only the shop's Yes fills a field (programme Q18). */
  const [heard, setHeard] = useState<{ readId: string; numbers: HeardNumber[] } | null>(null);
  const { numbersLeft } = screen;
  useEffect(() => {
    if (!heard || !numbersLeft || suggest.running) return;
    screen.numbers.adopt({ ...asRead(heard.numbers), askId: heard.readId });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- handed over once, when the card's turn comes
    setHeard(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the card's turn comes
  }, [heard, numbersLeft, suggest.running]);

  const write = useCallback(
    async (body: VideoUseBody) => {
      if (!read || !draft.productId) return;
      // A photo save still on its way carries the old version: let it land before the use moves it.
      await photos.settled();
      const notes = notesNow.current;
      const used = await video.use(read.id, { ...body, notes });
      if (!used) return;
      onUsed();
      if (used.gallery) photos.adoptGallery(used.gallery);
      if (read.numbers.length > 0) setHeard({ readId: read.id, numbers: read.numbers });
      const all = appendWords(notes, body.text ?? "");
      suggest.setNotes(all);
      const mode = afterUse(used);
      if (mode === AFTER_USE.SHOW) suggest.adopt(resultOfUse(used, photos.landedNow(), suggest.usage));
      else if (mode === AFTER_USE.WRITE_AGAIN) await suggest.ask({ follow: read.id, notes: all });
      else if (mode === AFTER_USE.PHOTOS_CHANGED) suggest.show(PANEL.PHOTOS_CHANGED);
    },
    [read, draft.productId, suggest, photos, video, onUsed],
  );
  return { ...video, write };
}
