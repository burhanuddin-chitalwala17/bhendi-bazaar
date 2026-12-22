"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useOnline } from "@/hooks/core/useOnline";
import { browserPicksBackend, browserSetsBackend, createChatStore } from "@/lib/offline/draft-store";
import { CHAT_AUTHOR, CHAT_SET_KIND, type ChatDTO, type ChatMessageDTO, type ChatSetFields } from "@server/listing/chat/chat.types";
import { SALE_ITEM, type SaleItem } from "@server/catalog/product-draft.types";
import { CARD_COPY } from "./chat-copy";
import { mergeAfter } from "./chat-messages";
import { minimumItems } from "./chat-walk";
import { SENT, useChatSets } from "./useChatSets";
import { useAnswerCard } from "./useAnswerCard";
import { useChat } from "./useChat";
import { useChatDraft } from "./useChatDraft";
import { useChatPhotos } from "./useChatPhotos";
import { useChatSuggest } from "./useChatSuggest";
import { useChatSwitch } from "./useChatSwitch";

interface Args {
  orgId: string;
  orgCode: string | null;
  productId: string | null;
  team: boolean;
  initial: ChatDTO | null;
  returnFrom: string | null;
}

/** The minimum's items the chat asks with a card of its own (C3, Q12); the numbers are unit 6's. */
const ASKED_HERE: readonly SaleItem[] = [SALE_ITEM.CATEGORY, SALE_ITEM.NAME, SALE_ITEM.DESCRIPTION];

/**
 * Everything the chat does beyond showing messages, composed from one-job hooks (listing-chat ADR-0048): the product's
 * existence, the conversation, the photos and the suggestion, the sets and the card. The screen only draws it.
 */
export function useChatScreen({ orgId, orgCode, productId: startId, team, initial, returnFrom }: Args) {
  const online = useOnline();
  const store = useMemo(() => createChatStore(browserPicksBackend(), browserSetsBackend()), []);
  const [reason, setReason] = useState("");
  const reasonRef = useRef("");
  reasonRef.current = reason;
  const readReason = useCallback(() => reasonRef.current, []);
  const [sheet, setSheet] = useState(false);
  const [myself, setMyself] = useState(false);

  const draft = useChatDraft({ orgId, team, initialId: startId, initialVersion: initial?.product.version ?? null, reason: readReason });
  const chat = useChat(draft.source, initial, { madeHere: !startId });
  const dto = chat.chat;
  const questions = dto?.questions ?? [];
  const onSale = dto?.product.onSale ?? false;

  // The version the next set claims is the newest this screen has seen, from a read or from its own save.
  if (dto && dto.product.version > draft.versionRef.current) draft.versionRef.current = dto.product.version;

  const append = useCallback(
    (message: ChatMessageDTO) => chat.setChat((now) => (now ? { ...now, messages: mergeAfter(now.messages, [message]) } : now)),
    [chat.setChat], // eslint-disable-line react-hooks/exhaustive-deps -- a state setter
  );
  const sets = useChatSets({ productId: draft.productId, team, online, store, writer: draft.writer, versionRef: draft.versionRef, onSale, reason: readReason, append, reread: chat.reread });
  const card = useAnswerCard({ store, productId: draft.productId, questions, sets, orgId, team, reading: dto?.reading ?? null });
  const photos = useChatPhotos({ orgId, orgCode, team, online, draft });
  const suggest = useChatSuggest({ orgId, team, online, draft, photos, usageOn: sheet && online, afterAsk: () => void chat.reread() });

  const askFirst = useCallback(() => setSheet(true), []);
  const write = useCallback(() => void suggest.ask().then(() => undefined), [suggest]);
  // The sheet closes once the suggestion is on its way: its words are the chat's from there.
  useEffect(() => {
    if (suggest.running && sheet) setSheet(false);
  }, [suggest.running, sheet]);

  /** A field the shop typed or changed, sent as a set; resolves to the reason when it could not go. */
  const sendFields = useCallback(
    async (fields: ChatSetFields): Promise<string | null> => {
      if (!draft.productId) {
        try {
          await draft.ensure({ ...(fields.name ? { name: fields.name } : {}) });
          return null;
        } catch (error) {
          return error instanceof Error ? error.message : CARD_COPY.saveFailed;
        }
      }
      const outcome = await sets.send({ setId: crypto.randomUUID(), setKind: CHAT_SET_KIND.ANSWERS, fields });
      if (outcome.kind === SENT.REFUSED) return outcome.message;
      if (outcome.kind === SENT.FAILED) return CARD_COPY.saveFailed;
      return null;
    },
    [draft, sets],
  );

  const toForm = useChatSwitch({
    orgId, productId: draft.productId, team, questions, returnFrom,
    before: () =>
      card.count === 0
        ? null
        : card.saveNow().then((saved) => {
            if (saved > 0) toast.success(CARD_COPY.switchSaved(saved));
          }),
  });

  const open = minimumItems(questions);
  const here = ASKED_HERE.find((item) => open.includes(item)) ?? null;
  return {
    online, draft, chat, dto, questions, onSale, sets, card, photos, suggest, toForm, sendFields,
    reason, setReason,
    sheet, setSheet, askFirst, write,
    myself, chooseMyself: () => { setSheet(false); setMyself(true); },
    /** The minimum's item the chat asks itself next; with no draft and no suggestion, the name. */
    minimum: here ?? (!draft.productId && myself ? SALE_ITEM.NAME : null),
    numbersLeft: open.some((item) => !ASKED_HERE.includes(item) && item !== SALE_ITEM.PHOTO),
    photoLeft: !draft.productId || open.includes(SALE_ITEM.PHOTO),
    author: team ? CHAT_AUTHOR.TEAM : CHAT_AUTHOR.SHOP,
  };
}
export type ChatScreenState = ReturnType<typeof useChatScreen>;
