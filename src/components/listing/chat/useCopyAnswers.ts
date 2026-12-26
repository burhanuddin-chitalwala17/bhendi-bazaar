"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDebounce } from "@/hooks/core/useDebounce";
import { CHAT_SET_KIND, type CopyPreviewDTO } from "@server/listing/chat/chat.types";
import { adminChatApiClient } from "./adminChatApiClient";
import { chatApiClient } from "./chatApiClient";
import { COPY_VIEW, offered, type CopyOption } from "./chat-copy-plan";
import { SAME_COPY } from "./chat-copy";
import { SENT, type ChatSets } from "./useChatSets";

interface Args {
  orgId: string;
  productId: string | null;
  team: boolean;
  categoryId: string | null | undefined;
  sets: ChatSets;
  /** Remembers where a copied set came from, by its message id, for the line the chat writes ("Copied 4 answers from …"). */
  copied: (messageId: string, name: string) => void;
}

const SEARCH_MS = 300;

/**
 * "Same as…" (listing-chat C6, R7): the shop's products to copy answers from, what a copy would do, and the set that does it.
 * Photos, price, stock and weight never come over: the server decides what is copied and shows it back first (D6).
 */
export function useCopyAnswers({ orgId, productId, team, categoryId, sets, copied }: Args) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<(typeof COPY_VIEW)[keyof typeof COPY_VIEW]>(COPY_VIEW.LIST);
  const [query, setQuery] = useState("");
  const search = useDebounce(query, SEARCH_MS);
  const [options, setOptions] = useState<CopyOption[] | null>(null);
  const [listFailed, setListFailed] = useState(false);
  const [target, setTarget] = useState<CopyOption | null>(null);
  const [preview, setPreview] = useState<CopyPreviewDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = useRef(0);

  useEffect(() => {
    if (!open || team) return;
    const mine = ++run.current;
    const controller = new AbortController();
    setListFailed(false);
    // The newest of this product's own category is asked for by category, so a busy shop's latest kurta is found even when
    // the newest products overall are sarees; the shop's newest and any search come beside it.
    Promise.all([chatApiClient.shopProducts(orgId, search, controller.signal), categoryId ? chatApiClient.shopProducts(orgId, search, controller.signal, categoryId) : null])
      .then((found) => {
        const seen = new Map<string, CopyOption>();
        for (const list of found) for (const p of list?.products ?? []) seen.set(p.id, { id: p.id, name: p.name, categoryId: p.categoryId });
        if (mine === run.current) setOptions([...seen.values()]);
      })
      .catch(() => {
        if (mine === run.current && !controller.signal.aborted) setListFailed(true);
      });
    return () => controller.abort();
  }, [open, search, orgId, team, categoryId]);

  const reset = useCallback(() => {
    setView(COPY_VIEW.LIST);
    setTarget(null);
    setPreview(null);
    setFailed(false);
    setQuery("");
  }, []);

  const pick = useCallback(
    async (option: CopyOption) => {
      if (!productId) return;
      setTarget(option);
      setFailed(false);
      setBusy(true);
      try {
        setPreview(await (team ? adminChatApiClient.copyPreview(productId, option.id) : chatApiClient.copyPreview(orgId, productId, option.id)));
        setView(COPY_VIEW.CONFIRM);
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [orgId, productId, team],
  );

  const copy = useCallback(async () => {
    if (!target || !preview || preview.copies.length === 0) return;
    setBusy(true);
    setFailed(false);
    try {
      const outcome = await sets.send({ setId: crypto.randomUUID(), setKind: CHAT_SET_KIND.COPY, fromProductId: target.id, keys: preview.copies });
      if (outcome.kind === SENT.REFUSED || outcome.kind === SENT.FAILED) return setFailed(true);
      if (outcome.kind === SENT.SAVED && outcome.messageId) copied(outcome.messageId, preview.from.name?.trim() || SAME_COPY.untitled);
      setOpen(false);
      reset();
    } finally {
      setBusy(false);
    }
  }, [target, preview, sets, copied, reset]);

  const { latest, rest } = useMemo(() => offered(options ?? [], productId, categoryId), [options, productId, categoryId]);
  return {
    open,
    setOpen: (next: boolean) => {
      setOpen(next);
      if (!next) reset();
    },
    view, query, setQuery, loading: options === null && !listFailed, listFailed,
    latest, rest, searching: search.trim() !== "",
    pick, preview, target, busy, failed, copy,
    back: reset,
  };
}
export type CopyAnswers = ReturnType<typeof useCopyAnswers>;
