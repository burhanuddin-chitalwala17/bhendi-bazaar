"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useOnline } from "@/hooks/core/useOnline";
import { browserPicksBackend, browserSetsBackend, createChatStore } from "@/lib/offline/draft-store";
import { CHAT_AUTHOR, CHAT_LANGUAGE, CHAT_SET_KIND, type ChatDTO, type ChatMessageDTO, type ChatSetFields } from "@server/listing/chat/chat.types";
import { QUESTION_SECTION } from "@server/listing/listing-questions.types";
import { SALE_ITEM, type SaleItem } from "@server/catalog/product-draft.types";
import { CARD_COPY } from "./chat-copy";
import { mergeAfter } from "./chat-messages";
import { CARD_PART, minimumItems } from "./chat-walk";
import { joinNames } from "./chat-market";
import { askersOf } from "./chat-market";
import { CHANNEL_LABELS } from "@server/shared/channels";
import type { ChatLocation } from "./chat-categories";
import { useChatRead } from "./useChatRead";
import { useChatVoice } from "./useChatVoice";
import type { CardVoiceArgs } from "./CardVoiceBox";
import { useCopyAnswers } from "./useCopyAnswers";
import { useNumbersCard } from "./useNumbersCard";
import { usePutFromChat } from "./usePutFromChat";
import { useIsDesktopUp } from "@/hooks/core/useMediaQuery";
import { LIVE_SETTLE_MS, useSellPlaces } from "@/components/channel/useSellPlaces";
import { useTickedChannels } from "@/components/channel/useTickedChannels";
import { useReadyCard } from "@/components/shared/forms/product/useReadyCard";
import { SENT, useChatSets } from "./useChatSets";
import { useAnswerCard } from "./useAnswerCard";
import { useChat } from "./useChat";
import { useChatDraft } from "./useChatDraft";
import { useChatPhotos } from "./useChatPhotos";
import { useChatSuggest } from "./useChatSuggest";
import { useChatSwitch } from "./useChatSwitch";
import { useAutoScenes } from "./useAutoScenes";
import type { PreviewPart } from "@/components/shared/forms/product/BuyerPreview";
import type { ChatSetNumbers } from "@server/listing/chat/chat.types";
import { useMarketSend, type MarketSaved } from "./useMarketSend";

interface Args {
  orgId: string;
  orgCode: string | null;
  productId: string | null;
  team: boolean;
  initial: ChatDTO | null;
  returnFrom: string | null;
  /** The shop's pickup locations, for the numbers card (D7). */
  locations: readonly ChatLocation[];
}

/** The minimum's items the chat asks with a card of its own (C3, Q12); the numbers have the numbers card (C5). */
const ASKED_HERE: readonly SaleItem[] = [SALE_ITEM.CATEGORY, SALE_ITEM.NAME, SALE_ITEM.DESCRIPTION];

/**
 * Everything the chat does beyond showing messages, composed from one-job hooks (listing-chat ADR-0048): the product's
 * existence, the conversation, the photos and the suggestion, the sets and the card. The screen only draws it.
 */
export function useChatScreen({ orgId, orgCode, productId: startId, team, initial, returnFrom, locations }: Args) {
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
  const reading = dto?.reading ?? null;
  const [marketSaved, setMarketSaved] = useState<MarketSaved | null>(null);
  /** Whether the minimum's own card (name, description) is showing, which holds the numbers card back. */
  const minimumNow = useRef(false);
  // On a product on sale the places say which marketplace a set can be sent to (sale-preview D6).
  const hasMarketQuestions = questions.some((q) => q.section === QUESTION_SECTION.MARKETPLACE);
  const marketPlaces = useSellPlaces({ orgId, productId: draft.productId, team, enabled: onSale && hasMarketQuestions, version: dto?.product.version });
  const send = useMarketSend({ orgId, productId: draft.productId, team, onSale, places: marketPlaces.places, placesFailed: marketPlaces.failed });
  const card = useAnswerCard({ store, productId: draft.productId, questions, sets, orgId, team, reading });
  const market = useAnswerCard({
    store, productId: draft.productId, questions, sets, orgId, team, reading, part: CARD_PART.MARKETPLACE,
    sendTo: send.channelFor,
    onSaved: (keys, asked, outcome) => {
      const sent = send.afterSend(send.channelFor(asked) ?? "", (c) => CHANNEL_LABELS[c], outcome);
      setMarketSaved({ names: [...new Set(asked.filter((q) => keys.includes(q.key)).flatMap((q) => askersOf(q).map((c) => CHANNEL_LABELS[c])))], sent });
    },
  });
  // The "Saved. {marketplace} …" line is about the save just made; the next pick on the card is a new piece of work.
  useEffect(() => {
    if (market.count > 0) setMarketSaved((now) => (now ? null : now));
  }, [market.count]);
  const photos = useChatPhotos({ orgId, orgCode, team, online, draft });
  const suggest = useChatSuggest({ orgId, team, online, draft, photos, usageOn: sheet && online, afterAsk: () => void chat.reread() });

  // Scenes follow the reading the shop asked for, so the product's type is known; a read that failed still allows pictures of the cover.
  const scenes = useAutoScenes({ orgId, team, productId: draft.productId, start: !onSale && !suggest.running && suggest.asked, land: photos.keep });

  const askFirst = useCallback(() => setSheet(true), []);
  // Only the shop's own Write it for me closes the sheet: the automatic reading must not take it away while they add more photos.
  const tapped = useRef(false);
  const write = useCallback(() => {
    tapped.current = true;
    void suggest.ask();
  }, [suggest]);
  useEffect(() => {
    if (!suggest.running || !sheet || !tapped.current) return;
    tapped.current = false;
    setSheet(false);
  }, [suggest.running, sheet]);

  /** A field the shop typed or changed, sent as a set; resolves to the reason when it could not go. */
  const sendFields = useCallback(
    async (fields: ChatSetFields): Promise<string | null> => {
      if (!draft.productId) {
        try {
          await photos.commit(fields.name ? { name: fields.name } : {});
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
    [draft, photos, sets],
  );

  const unusualPrice = useRef<number | null>(null);
  /** A part changed in place on the preview: words go as a field set, the three numbers as a numbers set, as the cards send them. */
  const savePart = useCallback(
    async (part: PreviewPart, value: string): Promise<string | null> => {
      if (part === "name" || part === "description") return await sendFields({ [part]: value });
      if (part === "keyFeatures") return await sendFields({ keyFeatures: value.split("\n").map((l) => l.trim()).filter(Boolean) });
      const n = Number(value.replace(/[^\d.]/g, ""));
      if (!Number.isFinite(n) || n < 0 || (part !== "price" && !Number.isInteger(n))) return CARD_COPY.notANumber;
      let numbers: ChatSetNumbers;
      if (part === "price") numbers = { price: n };
      else if (part === "weight") numbers = { weightGrams: n };
      else {
        const place = locations.find((l) => l.isActive);
        if (!place) return CARD_COPY.noPlace;
        const seen = dto?.product.stock?.find((row) => row.orgAddressId === place.id)?.quantity;
        numbers = { stock: [{ orgAddressId: place.id, quantity: n, ...(seen !== undefined ? { seenQuantity: seen } : {}) }] };
      }
      // An unusual price is asked about once; saving the same figure again is the shop saying "yes, really".
      const confirm = part === "price" && unusualPrice.current === n;
      const outcome = await sets.send({ setId: crypto.randomUUID(), setKind: CHAT_SET_KIND.NUMBERS, numbers: confirm ? { ...numbers, confirmUnusual: true } : numbers });
      if (outcome.kind === SENT.UNUSUAL) {
        unusualPrice.current = n;
        return CARD_COPY.unusualPrice(outcome.category);
      }
      unusualPrice.current = null;
      if (outcome.kind === SENT.REFUSED) return outcome.message;
      if (outcome.kind === SENT.FAILED) return CARD_COPY.saveFailed;
      return null;
    },
    [sendFields, sets, locations, dto],
  );

  const language = dto?.language ?? CHAT_LANGUAGE.EN;
  const numbers = useNumbersCard({ sets, locations, held: dto?.product.stock ?? [], packOf: dto?.packOf ?? false, boxesOnly: team || (reading !== null && !reading.available) });
  const [copiedFrom, setCopiedFrom] = useState<Record<string, string>>({});
  const copy = useCopyAnswers({ orgId, productId: draft.productId, team, categoryId: dto?.product.categoryId, sets, copied: (messageId, name) => setCopiedFrom((now) => ({ ...now, [messageId]: name })) });
  const put = usePutFromChat({ api: draft.api, productId: draft.productId, team, reason: readReason, versionRef: draft.versionRef, reread: chat.reread });

  // The ready card (sale-preview P1): the places read once the draft holds the minimum, ticks defaulting to every ready one (D8).
  const readyNow = !!dto?.ready && !questions.some((q) => q.section === QUESTION_SECTION.REQUIRED);
  // From `lg:` the preview stands beside the chat, so the places are read for it too (sale-preview Q1).
  const live = useIsDesktopUp();
  const places = useSellPlaces({ orgId, productId: draft.productId, team, enabled: live ? readyNow || onSale : readyNow && !onSale, version: dto?.product.version, settleMs: live ? LIVE_SETTLE_MS : 0 });
  const ticks = useTickedChannels(places.places);
  const readyCard = useReadyCard({ missing: dto ? dto.product.missing : null, onSale, places: places.places });

  // A typed answer goes to the card its question belongs to; a number to the numbers card, never straight in (programme Q18).
  const sectionOf = (key: string) => questions.find((q) => q.key === key)?.section;
  const read = useChatRead({
    orgId, team, language, questions, reading,
    ensure: () => draft.ensure({ tags: [] }),
    openKey: card.walk.reviewing ? null : (card.walk.current?.key ?? null),
    accept: (match) => (match.fact && sectionOf(match.fact.key) === QUESTION_SECTION.MARKETPLACE ? market.accept(match) : card.accept(match)),
    sendFields,
    onNumbers: numbers.adopt,
    numbersWaiting: () => !!minimumNow.current,
    isMarketFact: (key) => sectionOf(key) === QUESTION_SECTION.MARKETPLACE,
    reread: chat.reread,
    append,
  });

  // The microphone in the message box, and in each card's Other box (voice-input V1): the words land there to correct.
  const voice = useChatVoice({ orgId, team, online, productId: draft.productId, ensure: () => draft.ensure({ tags: [] }), reading, text: read.text, setText: read.setText });
  const cardVoice: Omit<CardVoiceArgs, "factKey"> | undefined = team ? undefined : { orgId, productId: draft.productId, online, reading, ensure: () => draft.ensure({ tags: [] }) };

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
  const numbersLeft = open.some((item) => !ASKED_HERE.includes(item) && item !== SALE_ITEM.PHOTO);
  const here = ASKED_HERE.find((item) => open.includes(item)) ?? null;
  minimumNow.current = !!(here ?? (!draft.productId && myself ? SALE_ITEM.NAME : null));
  return {
    online, draft, chat, dto, voice, places, live, ticks, readyCard, cardVoice, questions, onSale, sets, card, market, marketSaved, marketSend: send, marketSendTo: send.channelFor, numbers, read, copy, copiedFrom, put, language, photos, suggest, scenes, toForm, sendFields,
    reason, setReason,
    sheet, setSheet, askFirst, write, savePart,
    myself, chooseMyself: () => { setSheet(false); setMyself(true); },
    /** The minimum's item the chat asks itself next; with no draft and no suggestion, the name. */
    minimum: here ?? (!draft.productId && myself ? SALE_ITEM.NAME : null),
    /** The minimum still lacks price, stock or packed weight: the numbers come before the required questions (D2). */
    numbersLeft,
    /** The numbers card stands for those, or for a message that put numbers in it (C5). */
    numbersOpen: numbersLeft || numbers.engaged,
    orgId,
    /** Bhendi-Bazaar.Com's own needs are met: the minimum and every required fact (C7, A8). */
    ready: !!dto?.ready && !questions.some((q) => q.section === QUESTION_SECTION.REQUIRED),
    // Until two photos are in: the auto reading needs two, so the shop can always add the second (auto-listing ux.md step 1).
    photoLeft: !draft.productId || open.includes(SALE_ITEM.PHOTO),
    author: team ? CHAT_AUTHOR.TEAM : CHAT_AUTHOR.SHOP,
  };
}
export type ChatScreenState = ReturnType<typeof useChatScreen>;
