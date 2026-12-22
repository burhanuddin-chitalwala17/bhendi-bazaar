"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import type { ChatDTO } from "@server/listing/chat/chat.types";
import { mergeAfter, mergeBefore } from "./chat-messages";
import type { ChatSource } from "./chatSource";

/** The chat reads again this often while it is open: another member's sets are rare (D12). */
export const CHAT_POLL_MS = 30_000;
/** Away this long, what is new is marked "New since you were here" (C1 Stale). */
export const CHAT_AWAY_MS = 10 * 60_000;

export const CHAT_STATUS = { OPENING: "opening", READY: "ready", FAILED: "failed", GONE: "gone" } as const;
export type ChatStatus = (typeof CHAT_STATUS)[keyof typeof CHAT_STATUS];
export const EARLIER = { IDLE: "idle", LOADING: "loading", FAILED: "failed" } as const;
export type EarlierState = (typeof EARLIER)[keyof typeof EARLIER];

const isGone = (error: unknown) => error instanceof ApiError && error.status === 404;

interface Options {
  /** The product was made by this screen's first change: its chat opens with the new product's own first line (D1). */
  madeHere?: boolean;
  pollMs?: number;
  awayMs?: number;
  now?: () => number;
}

/**
 * The conversation as a screen holds it (listing-chat C1): the latest messages, earlier ones on request, what is new since
 * the last read, and the product's state. Messages are only ever merged by id, so a page that overlaps a poll shows nothing twice.
 */
export function useChat(source: ChatSource | null, initial: ChatDTO | null, options: Options = {}) {
  const { pollMs = CHAT_POLL_MS, awayMs = CHAT_AWAY_MS, now = Date.now, madeHere = false } = options;
  const [chat, setChat] = useState<ChatDTO | null>(initial);
  const [status, setStatus] = useState<ChatStatus>(initial || !source ? CHAT_STATUS.READY : CHAT_STATUS.OPENING);
  const [earlier, setEarlier] = useState<EarlierState>(EARLIER.IDLE);
  const [newSinceId, setNewSinceId] = useState<string | null>(null);
  const chatRef = useRef(chat);
  chatRef.current = chat;
  const busy = useRef({ earlier: false, fresh: false });
  const hiddenAt = useRef<number | null>(null);
  /** Set when the person was away long enough; consumed by the next refresh that actually runs, even if one was in flight. */
  const awayPending = useRef(false);

  const open = useCallback(async (fresh = false) => {
    if (!source) return;
    setStatus(CHAT_STATUS.OPENING);
    try {
      const read = await source.open(undefined, fresh);
      setChat(read);
      setStatus(CHAT_STATUS.READY);
    } catch (error) {
      setStatus(isGone(error) ? CHAT_STATUS.GONE : CHAT_STATUS.FAILED);
    }
  }, [source]);

  // Opens for the product this screen was made for, or for the one its first change made (a new product has no source until then).
  useEffect(() => {
    if (source && !chatRef.current) void open(madeHere);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  /**
   * The product's state read again (what a saved set answered moves the questions), keeping the lines held and any the server
   * has beyond them; a failed read changes nothing, the next poll tries again.
   */
  const reread = useCallback(async (): Promise<ChatDTO | null> => {
    if (!source) return null;
    try {
      const state = await source.open();
      setChat((now) => (now ? { ...state, messages: mergeAfter(now.messages, state.messages), hasMore: now.hasMore } : state));
      setStatus(CHAT_STATUS.READY);
      return state;
    } catch (error) {
      if (isGone(error)) setStatus(CHAT_STATUS.GONE);
      return null;
    }
  }, [source]);

  const loadEarlier = useCallback(async () => {
    const held = chatRef.current;
    if (!source || !held || !held.hasMore || busy.current.earlier || held.messages.length === 0) return;
    busy.current.earlier = true;
    setEarlier(EARLIER.LOADING);
    try {
      const page = await source.before(held.messages[0].id);
      setChat((now) => (now ? { ...now, messages: mergeBefore(now.messages, page.messages), hasMore: page.hasMore } : now));
      setEarlier(EARLIER.IDLE);
    } catch (error) {
      if (isGone(error)) setStatus(CHAT_STATUS.GONE);
      setEarlier(EARLIER.FAILED);
    } finally {
      busy.current.earlier = false;
    }
  }, [source]);

  /** What is new, oldest first; the product's state is read again only when something arrived. */
  const refresh = useCallback(
    async (away: boolean) => {
      if (away) awayPending.current = true;
      if (!source || !chatRef.current || busy.current.fresh) return;
      busy.current.fresh = true;
      try {
        let arrived: string | null = null;
        for (let round = 0; round < 5; round += 1) {
          const held: ChatDTO | null = chatRef.current;
          if (!held || held.messages.length === 0) break;
          const page = await source.after(held.messages[held.messages.length - 1].id);
          if (page.messages.length === 0) break;
          arrived ??= page.messages[0].id;
          const next: ChatDTO = { ...held, messages: mergeAfter(held.messages, page.messages) };
          chatRef.current = next;
          setChat(next);
          if (!page.hasMore) break;
        }
        if (arrived) {
          if (awayPending.current) setNewSinceId((marked) => marked ?? arrived);
          const state = await source.open();
          setChat((now) => (now ? { ...state, messages: now.messages, hasMore: now.hasMore } : now));
        }
      } catch (error) {
        if (isGone(error)) setStatus(CHAT_STATUS.GONE);
      } finally {
        awayPending.current = false;
        busy.current.fresh = false;
      }
    },
    [source],
  );

  useEffect(() => {
    if (!source || status !== CHAT_STATUS.READY) return;
    const regain = () => {
      const away = hiddenAt.current !== null && now() - hiddenAt.current >= awayMs;
      hiddenAt.current = null;
      void refresh(away);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt.current = now();
      else regain();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", regain);
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden" && navigator.onLine !== false) void refresh(false);
    }, pollMs);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", regain);
      clearInterval(timer);
    };
  }, [source, status, refresh, pollMs, awayMs, now]);

  return useMemo(
    () => ({ chat, status, earlier, newSinceId, loadEarlier, retryOpen: () => open(), setChat, reread }),
    [chat, status, earlier, newSinceId, loadEarlier, open, reread],
  );
}
