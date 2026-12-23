"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { TEAM_REASON_REQUIRED } from "@/lib/validation/schemas/product.schema";
import type { ChatStore, QueuedSet } from "@/lib/offline/draft-store";
import { CHAT_AUTHOR, CHAT_MESSAGE_KIND, type ChatSendResultDTO, type ChatDTO, type ChatMessageDTO, type ChatSetInput } from "@server/listing/chat/chat.types";
import { failureOfSet, SET_FAILURE } from "./chat-conflict";
import type { ChatWriter } from "./chatSource";

export const SENT = { SAVED: "saved", QUEUED: "queued", CONFLICT: "conflict", STALE: "stale", REFUSED: "refused", FAILED: "failed", UNUSUAL: "unusual" } as const;
export type SendOutcome =
  | { kind: typeof SENT.SAVED; facts: string[]; messageId: string | null; send: ChatSendResultDTO | null }
  | { kind: typeof SENT.UNUSUAL; field: "price" | "mrp"; category: string | null }
  | { kind: typeof SENT.QUEUED }
  | { kind: typeof SENT.CONFLICT }
  | { kind: typeof SENT.STALE }
  | { kind: typeof SENT.REFUSED; message: string }
  | { kind: typeof SENT.FAILED };

export type SetDraft = Omit<ChatSetInput, "seenVersion">;

interface Args {
  productId: string | null;
  team: boolean;
  online: boolean;
  store: ChatStore;
  writer: ChatWriter | null;
  /** The version a set is compared against: this screen's one copy, moved by draft saves and sets alike. */
  versionRef: { current: number };
  onSale: boolean;
  reason: () => string;
  /** A saved set's line goes in at once, without waiting for the next poll (listing-chat U4's seam). */
  append: (message: ChatMessageDTO) => void;
  /** The product's state read again: what a set answered moves the questions. */
  reread: () => Promise<ChatDTO | null>;
}

/** The numbers card's keys are the minimum's own: price, stock and packed weight (the words "Saved: price, stock, packed weight."). */
const numbersKeys = (n: NonNullable<SetDraft["numbers"]>): string[] => [
  ...(n.price !== undefined ? ["price"] : []), ...(n.mrp !== undefined ? ["mrp"] : []), ...(n.stock ? ["stock"] : []),
  ...(n.weightGrams !== undefined ? ["weight"] : []), ...(n.packQuantity !== undefined ? ["packQuantity"] : []),
];

export const factsOf = (input: SetDraft): string[] => [
  ...Object.keys(input.fields ?? {}), ...Object.keys(input.answers ?? {}), ...(input.numbers ? numbersKeys(input.numbers) : []), ...(input.keys ?? []),
];

/**
 * The shop's saved sets (listing-chat D3, C9): each goes with the version the last one returned, waits on the phone when
 * there is no connection and goes in order when it is back, replays when its reply was lost (same `setId`), asks which to keep
 * when someone else changed the product, and can be undone while it is the last. One job: sending; the cards decide what to send.
 */
export function useChatSets(args: Args) {
  const { productId, store } = args;
  const latest = useRef(args);
  latest.current = args;
  const [queue, setQueue] = useState<QueuedSet[]>([]);
  const queueRef = useRef<QueuedSet[]>([]);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [conflict, setConflict] = useState<{ who: string; set: QueuedSet } | null>(null);
  const [stale, setStale] = useState<QueuedSet | null>(null);
  const [undoable, setUndoable] = useState<{ messageId: string; version: number } | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);
  const versionRef = args.versionRef;
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const outcomes = useRef(new Map<string, SendOutcome>());
  const loaded = useRef<string | null>(null);
  /** Sets made on this screen: a failure the shop is looking at is theirs to retry, so it leaves the line. One loaded from the phone stays. */
  const interactive = useRef(new Set<string>());
  /** A conflict or a put-on-sale question is waiting on the shop: nothing goes behind it until it is answered. */
  const blocked = useRef(false);

  const put = useCallback((next: QueuedSet[]) => {
    queueRef.current = next;
    setQueue(next);
  }, []);

  const flushOnce = useCallback(async () => {
    let saved = 0;
    if (blocked.current) return;
    setFailed(false);
    try {
      while (queueRef.current.length > 0) {
        const head = queueRef.current[0];
        const o = latest.current;
        const id = head.input.setId;
        if (!o.writer || !o.productId) return;
        if (!o.online) {
          outcomes.current.set(id, { kind: SENT.QUEUED });
          return;
        }
        if (!head.wasOnSale && o.onSale) {
          blocked.current = true;
          setStale(head);
          outcomes.current.set(id, { kind: SENT.STALE });
          return;
        }
        setSending(true);
        const done = async () => {
          await o.store.unqueue(o.productId!, id);
          put(queueRef.current.filter((s) => s.input.setId !== id));
        };
        try {
          const res = await o.writer.saveSet({ ...head.input, seenVersion: versionRef.current });
          if (res.status !== "saved") {
            // A price far from what the category sells for was not saved: the numbers card asks for it again (D7).
            await done();
            outcomes.current.set(id, res.status === "unusual" ? { kind: SENT.UNUSUAL, field: res.field, category: res.category } : { kind: SENT.FAILED });
            continue;
          }
          versionRef.current = res.version;
          await done();
          saved += 1;
          if (res.messageId) {
            o.append({
              id: res.messageId, createdAt: new Date().toISOString(),
              author: { kind: o.team ? CHAT_AUTHOR.TEAM : CHAT_AUTHOR.SHOP, name: null, mine: true },
              kind: CHAT_MESSAGE_KIND.SAVED_SET, text: null, sentence: null, facts: res.facts, setKind: head.input.setKind,
            });
          }
          setUndoable(res.undoAvailable && res.messageId ? { messageId: res.messageId, version: res.version } : null);
          setUndoError(null);
          outcomes.current.set(id, { kind: SENT.SAVED, facts: res.facts, messageId: res.messageId, send: head.input.sendTo ? { sent: res.sent ?? null, sendFailed: res.sendFailed ?? false } : null });
        } catch (error) {
          const why = failureOfSet(error);
          if (why.kind === SET_FAILURE.OFFLINE) {
            outcomes.current.set(id, { kind: SENT.QUEUED });
            return;
          }
          if (why.kind === SET_FAILURE.CONFLICT) {
            const state = await o.reread();
            if (state) versionRef.current = Math.max(versionRef.current, state.product.version);
            blocked.current = true;
            if (state?.product.onSale && !head.wasOnSale) {
              setStale(head);
              outcomes.current.set(id, { kind: SENT.STALE });
            } else {
              setConflict({ who: why.who, set: head });
              outcomes.current.set(id, { kind: SENT.CONFLICT });
            }
            return;
          }
          if (why.kind === SET_FAILURE.REFUSED) {
            await done();
            outcomes.current.set(id, { kind: SENT.REFUSED, message: why.message });
            continue;
          }
          outcomes.current.set(id, { kind: SENT.FAILED });
          if (interactive.current.has(id)) {
            await done();
            continue;
          }
          setFailed(true);
          return;
        }
      }
    } finally {
      setSending(false);
      if (saved > 0) await latest.current.reread();
    }
  }, [put]);

  const flush = useCallback(() => {
    const link = chain.current.then(flushOnce);
    chain.current = link.catch(() => undefined);
    return link;
  }, [flushOnce]);

  // What waited on the phone when the screen closed, back in line.
  useEffect(() => {
    if (!productId || loaded.current === productId) return;
    loaded.current = productId;
    let live = true;
    void store.queued(productId).then((held) => {
      if (!live || held.length === 0) return;
      put([...held.filter((h) => !queueRef.current.some((q) => q.input.setId === h.input.setId)), ...queueRef.current]);
      void flush();
    });
    return () => void (live = false);
  }, [productId, store, put, flush]);

  // The connection is back.
  useEffect(() => {
    if (args.online && queueRef.current.length > 0 && !conflict && !stale) void flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the connection is what moves this
  }, [args.online, args.writer]);

  const send = useCallback(
    async (input: SetDraft): Promise<SendOutcome> => {
      const o = latest.current;
      if (!o.productId) return { kind: SENT.REFUSED, message: "" };
      if (o.team && o.reason().trim().length < 3) return { kind: SENT.REFUSED, message: TEAM_REASON_REQUIRED };
      const held = { productId: o.productId, input, wasOnSale: o.onSale, at: Date.now() };
      put([...queueRef.current.filter((s) => s.input.setId !== input.setId), { ...held, key: `${o.productId}|${input.setId}` }]);
      await o.store.queue(o.productId, held);
      outcomes.current.delete(input.setId);
      interactive.current.add(input.setId);
      await flush();
      return outcomes.current.get(input.setId) ?? { kind: SENT.QUEUED };
    },
    [flush, put],
  );

  /** "Which should it be?": mine goes again on the newer copy, theirs leaves mine behind. */
  const resolveConflict = useCallback(
    async (keepMine: boolean) => {
      const held = conflict;
      if (!held) return;
      blocked.current = false;
      setConflict(null);
      const state = await latest.current.reread();
      if (state) versionRef.current = Math.max(versionRef.current, state.product.version);
      if (!keepMine) {
        await latest.current.store.unqueue(held.set.productId, held.set.input.setId);
        put(queueRef.current.filter((s) => s.input.setId !== held.set.input.setId));
      } else await flush();
    },
    [conflict, flush, put],
  );

  /** Put on sale on another device while sets waited: Send changes it for buyers, Discard drops them. */
  const resolveStale = useCallback(
    async (sendThem: boolean) => {
      const held = stale;
      if (!held) return;
      blocked.current = false;
      setStale(null);
      if (!sendThem) {
        await latest.current.store.unqueue(held.productId, held.input.setId);
        put(queueRef.current.filter((s) => s.input.setId !== held.input.setId));
        return;
      }
      const state = await latest.current.reread();
      if (state) versionRef.current = Math.max(versionRef.current, state.product.version);
      put(queueRef.current.map((s) => (s.input.setId === held.input.setId ? { ...s, wasOnSale: true } : s)));
      await flush();
    },
    [stale, flush, put],
  );

  /** Undo the last set, whatever saved it (Q3); the server refuses once the product changed since. */
  const undo = useCallback(async () => {
    const o = latest.current;
    const held = undoable;
    if (!held || !o.writer || undoBusy) return;
    setUndoBusy(true);
    setUndoError(null);
    try {
      const res = await o.writer.undo({ messageId: held.messageId, seenVersion: held.version });
      versionRef.current = res.version;
      setUndoable(null);
      if (res.messageId) {
        o.append({
          id: res.messageId, createdAt: new Date().toISOString(),
          author: { kind: o.team ? CHAT_AUTHOR.TEAM : CHAT_AUTHOR.SHOP, name: null, mine: true },
          kind: CHAT_MESSAGE_KIND.UNDONE_SET, text: null, sentence: null, facts: res.facts, setKind: null,
        });
      }
      await o.reread();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setUndoable(null);
      setUndoError(error instanceof ApiError ? error.message : null);
    } finally {
      setUndoBusy(false);
    }
  }, [undoable, undoBusy]);

  const pending = useMemo(() => queue.map((set, i) => ({ setId: set.input.setId, facts: factsOf(set.input), sending: sending && i === 0 })), [queue, sending]);
  return {
    pending,
    /** Facts a waiting set will save, so no card asks them again meanwhile. */
    pendingKeys: useMemo(() => queue.flatMap((set) => factsOf(set.input)), [queue]),
    waiting: queue.length > 0 && (!args.online || failed),
    failed,
    retry: () => void flush(),
    conflict,
    resolveConflict,
    stale,
    resolveStale,
    undoable,
    undoBusy,
    undoError,
    undo,
    send,
    queuedFor: (setId: string) => queue.some((s) => s.input.setId === setId),
  };
}
export type ChatSets = ReturnType<typeof useChatSets>;
