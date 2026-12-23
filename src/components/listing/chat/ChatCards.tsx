"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { PANEL } from "@/components/shared/forms/product/assist-panel";
import { QUESTION_SECTION } from "@server/listing/listing-questions.types";
import { categoryPathOf } from "@/components/shared/forms/product/CategoryPicker";
import { CARD_COPY, CHAT_COPY } from "./chat-copy";
import type { CategoryOption } from "./chat-categories";
import { AnswerCard } from "./AnswerCard";
import { MarketplaceCard } from "./MarketplaceCard";
import { MinimumCard } from "./MinimumCard";
import { NumbersCard } from "./NumbersCard";
import { ReadyCard } from "./ReadyCard";
import { SameAsPicker } from "./SameAsPicker";
import { SAME_COPY } from "./chat-copy";
import { PhotoSheet } from "./PhotoSheet";
import { ensuredOf } from "./useChatVoice";
import { useVideoAdd } from "@/components/listing/video/useVideoAdd";
import { WhatWeFound } from "@/components/listing/video/WhatWeFound";
import { useFoundInChat } from "./useFoundInChat";
import { SetQuestions } from "./SetNotices";
import { SuggestStatus } from "./SuggestStatus";
import { SuggestionCard } from "./SuggestionCard";
import type { ChatScreenState } from "./useChatScreen";

/**
 * What stands under the messages (listing-chat C2-C4, C9): Add photos while there are none, the suggestion's progress and card,
 * the minimum's own questions, the question card, and any choice a save is waiting on. The messages themselves are the list's.
 */
export function ChatCards({ screen, categories, team }: { screen: ChatScreenState; categories: CategoryOption[]; team: boolean }) {
  const { suggest, photos, sets, card, dto, onSale } = screen;
  const category = dto?.product.categoryId ? (categoryPathOf(dto.product.categoryId, categories).split(" › ").pop() || SAME_COPY.thisCategory) : SAME_COPY.thisCategory;
  const reasonMissing = team && screen.reason.trim().length < 3;
  const noChat = !dto;
  // The photo sheet's "Add a video instead": the draft is made as a spoken note's is, and the chat has its own "I'll write it myself" (D1).
  const video = useVideoAdd({
    orgId: screen.orgId,
    team,
    online: screen.online,
    enabled: !team,
    productId: screen.draft.productId,
    ensure: ensuredOf(() => screen.draft.ensure({ tags: [] }), screen.online),
    usage: suggest.usage,
    hasPhotos: photos.count > 0,
    // One look when a draft opens, so what a video found waits here for the shop (Q9); then it follows the sheet or a send.
    watch: screen.sheet || !!screen.draft.productId,
    onGallery: onSale ? undefined : photos.adoptGallery,
  });
  const found = useFoundInChat(screen, video.found, video.used);
  return (
    <div className="space-y-4">
      {team && (
        <Input aria-label={CARD_COPY.teamReason} placeholder={CARD_COPY.teamReason} value={screen.reason} onChange={(e) => screen.setReason(e.target.value)} />
      )}
      <SetQuestions sets={sets} />
      {screen.photoLeft && !team && (
        <Button type="button" variant="outline" className="min-h-10" onClick={screen.askFirst}>
          <Icon name="photo" size="sm" />
          {CHAT_COPY.addPhotos}
        </Button>
      )}
      {video.found && (
        <WhatWeFound
          read={video.found}
          galleryCount={photos.count}
          notes={suggest.notes}
          busy={found.busy}
          problem={found.state}
          onWrite={(body) => void found.write(body)}
          onLeave={() => {
            video.used();
            if (!screen.sheet) screen.askFirst();
          }}
        />
      )}
      <SuggestStatus
        panel={suggest.panel}
        slow={suggest.slow}
        photos={photos.count}
        onTryAgain={() => void suggest.ask()}
        onFillMyself={screen.chooseMyself}
        onReplacePhoto={screen.askFirst}
      />
      {suggest.result && suggest.panel.kind !== PANEL.WRITING && (
        <SuggestionCard
          result={suggest.result}
          categories={categories}
          onSale={onSale}
          onChange={screen.sendFields}
          onUse={screen.sendFields}
        />
      )}
      {!noChat && screen.minimum && !suggest.running && (
        <MinimumCard key={screen.minimum} item={screen.minimum} categories={categories} onSave={screen.sendFields} />
      )}
      {!noChat && !screen.minimum && !suggest.running && screen.numbersOpen && (
        <NumbersCard card={screen.numbers} reading={{ busy: screen.read.busy, slow: screen.read.slow }} orgId={screen.orgId} language={screen.language} category={category} team={team} />
      )}
      {!noChat && !screen.minimum && !suggest.running && !screen.numbersLeft && (
        <AnswerCard
          card={card}
          onSale={onSale}
          voice={screen.cardVoice}
          under={(question) =>
            question.section === QUESTION_SECTION.TYPE && !team ? <SameAsPicker copy={screen.copy} questions={screen.questions} category={category} /> : null
          }
        />
      )}
      {!noChat && !screen.minimum && !suggest.running && !screen.numbersLeft && screen.ready && !onSale && (
        <ReadyCard screen={screen} language={screen.language} unchecked={dto?.product.marked ?? 0} team={team} />
      )}
      {!noChat && !screen.minimum && !suggest.running && !screen.numbersLeft && (
        <MarketplaceCard card={screen.market} voice={screen.cardVoice} language={screen.language} onSale={onSale} ready={screen.ready} saved={screen.marketSaved} send={screen.marketSend} orgId={screen.orgId} productId={screen.draft.productId} team={team} />
      )}
      {reasonMissing && <p className="sr-only">{CARD_COPY.teamReason}</p>}
      <PhotoSheet
        open={screen.sheet}
        onOpenChange={screen.setSheet}
        photos={photos}
        panel={suggest.panel}
        notes={suggest.notes}
        onNotes={suggest.setNotes}
        online={screen.online}
        writing={suggest.running}
        onWrite={screen.write}
        onMyself={screen.chooseMyself}
        video={video}
        counts={(suggest.result?.askedOnProduct ?? 0) === 0}
      />
    </div>
  );
}
