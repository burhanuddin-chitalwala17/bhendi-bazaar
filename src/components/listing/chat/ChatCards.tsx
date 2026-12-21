"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { PANEL } from "@/components/shared/forms/product/assist-panel";
import { CARD_COPY, CHAT_COPY } from "./chat-copy";
import type { CategoryOption } from "./chat-categories";
import { AnswerCard } from "./AnswerCard";
import { MinimumCard } from "./MinimumCard";
import { PhotoSheet } from "./PhotoSheet";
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
  const reasonMissing = team && screen.reason.trim().length < 3;
  const noChat = !dto;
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
      {!noChat && !screen.minimum && !suggest.running && <AnswerCard card={card} onSale={onSale} />}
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
      />
    </div>
  );
}
