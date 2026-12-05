"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MESSAGE_STATE } from "@server/inbox/inbox.types";
import type { InboxChangesDTO, MessageDTO, ThreadDTO } from "@server/inbox/inbox-view.types";
import { inboxApiClient } from "./inboxApiClient";

/** A failed mark-read is asked again after this. */
export const READ_RETRY_MS = 5_000;

const byTime = (a: MessageDTO, b: MessageDTO) => a.sentAt.localeCompare(b.sentAt) || a.id.localeCompare(b.id);
const seq = (m: MessageDTO) => BigInt(m.changeSeq || "0");

/**
 * Merge by id, a strictly newer change winning, so a poll already in flight cannot bring back a state
 * shown since. A reply in `gone` (undone) leaves the thread: Undo put it back in the box.
 */
export function mergeMessages(shown: readonly MessageDTO[], incoming: readonly MessageDTO[], gone: ReadonlySet<string> = new Set()): MessageDTO[] {
  const byId = new Map(shown.map((m) => [m.id, m]));
  for (const message of incoming) {
    const before = byId.get(message.id);
    if (!before || seq(message) > seq(before)) byId.set(message.id, message);
  }
  return [...byId.values()].filter((m) => m.state !== MESSAGE_STATE.CANCELLED && !gone.has(m.id)).sort(byTime);
}

/**
 * One thread's messages (R2, R3, R8): the page the server read, older ones on scroll up, and changes
 * from the feed. Opening it marks it read for every member (Q3), up to the newest message seen; the
 * buyer writing again re-reads the conversation, so the reply box follows the window (R6).
 */
export function useThread(orgId: string, initial: ThreadDTO, onRead: () => void) {
  const [conversation, setConversation] = useState(initial.conversation);
  const gone = useRef(new Set<string>());
  const [messages, setMessages] = useState(() => mergeMessages([], initial.messages));
  const [older, setOlder] = useState(initial.older);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [readAttempt, setReadAttempt] = useState(0);
  const id = initial.conversation.id;
  const readThrough = useRef<string | null>(null);
  const readHandler = useRef(onRead);
  readHandler.current = onRead;

  // Read through the newest message seen; the feed's unread flag on a buyer's new message reads it again.
  useEffect(() => {
    const seen = conversation.lastMessageAt;
    if (!conversation.unread || readThrough.current === seen) return;
    readThrough.current = seen;
    let retry: ReturnType<typeof setTimeout> | undefined;
    inboxApiClient
      .markRead(orgId, id, seen)
      .then(({ unread }) => {
        if (!unread) {
          setConversation((c) => ({ ...c, unread: false }));
          readHandler.current();
        }
      })
      .catch(() => {
        readThrough.current = null;
        retry = setTimeout(() => setReadAttempt((n) => n + 1), READ_RETRY_MS);
      });
    return () => clearTimeout(retry);
  }, [orgId, id, conversation.unread, conversation.lastMessageAt, readAttempt]);

  // A newer message may open or shut the window: the reply box's state is the server's to say.
  const firstSeen = useRef(initial.conversation.lastMessageAt);
  useEffect(() => {
    if (conversation.lastMessageAt === firstSeen.current) return;
    firstSeen.current = conversation.lastMessageAt;
    inboxApiClient
      .thread(orgId, id)
      .then((page) => setConversation((c) => ({ ...c, reply: page.conversation.reply, lastInboundAt: page.conversation.lastInboundAt })))
      .catch(() => undefined);
  }, [orgId, id, conversation.lastMessageAt]);

  const loadOlder = useCallback(async () => {
    if (!older || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError(null);
    try {
      const page = await inboxApiClient.thread(orgId, id, older);
      setMessages((shown) => mergeMessages(shown, page.messages, gone.current));
      setOlder(page.older);
    } catch (e) {
      setOlderError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingOlder(false);
    }
  }, [orgId, id, older, loadingOlder]);

  const applyChanges = useCallback(
    (changes: InboxChangesDTO) => {
      const row = changes.conversations.find((c) => c.id === id);
      if (row) setConversation((c) => ({ ...c, ...row }));
      if (changes.messages.length > 0) setMessages((shown) => mergeMessages(shown, changes.messages, gone.current));
    },
    [id],
  );

  /** A reply just sent shows at once; the feed's version replaces it. */
  const addLocal = useCallback((message: MessageDTO) => setMessages((shown) => mergeMessages(shown, [message], gone.current)), []);
  /** Undo or Try again moved a reply: show its new state before the feed does. */
  const patchLocal = useCallback((messageId: string, patch: Partial<MessageDTO>) => {
    if (patch.state === MESSAGE_STATE.CANCELLED) gone.current.add(messageId);
    setMessages((shown) => mergeMessages(shown.map((m) => (m.id === messageId ? { ...m, ...patch } : m)), [], gone.current));
  }, []);

  return { conversation, messages, older, loadingOlder, olderError, loadOlder, applyChanges, addLocal, patchLocal };
}
