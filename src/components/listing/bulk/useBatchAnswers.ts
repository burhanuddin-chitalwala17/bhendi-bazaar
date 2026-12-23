"use client";

import { useCallback, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { PRODUCT_REFUSAL, type BatchQuestionCardDTO, type ProductOutcomeDTO } from "@server/listing/bulk/batch.types";
import type { CardAnswer } from "@/components/listing/QuestionCard";
import { batchApiClient } from "./batchApiClient";
import { BULK_COPY } from "./bulk-copy";
import type { AdoptedVersions } from "./useAdoptedVersions";
import type { ActiveClock } from "./active-clock";

/** What the queue says after an answer: the line, who it changed, and which apply Undo names. */
export interface AnswerNotice {
  text: string;
  /** The apply Undo may name; absent for a skip and for an undo. */
  undoId?: string;
  /** One line per product that was left as it was. */
  lines: string[];
}

interface Options {
  orgId: string;
  batchId: string;
  refresh: () => Promise<unknown>;
  clock: ActiveClock;
  versions: AdoptedVersions;
}

const labelOf = (card: BatchQuestionCardDTO, answer: CardAnswer): string => {
  if (typeof answer === "boolean") return answer ? "Yes" : "No";
  return card.options.find((o) => o.key === answer)?.label ?? String(answer);
};

/** Why a write that failed says so: an unsure write says it may still have landed, anything else is the card's own line. */
export const failureLine = (error: unknown, fallback: string): string => (error instanceof ApiError && error.mayHaveLanded ? error.message : fallback);

const namesOf = (products: readonly ProductOutcomeDTO[], reason: string) =>
  products.flatMap((p) => (p.status === "refused" && p.reason === reason ? [p.name?.trim() || BULK_COPY.card.untitled] : []));

/**
 * Applying one answer across the ticked products, "Not sure", a typed "Other", and Undo (bulk-photo-drop D7, B5). Each call is
 * one card's: its button is busy and its failure is its own line. Versions the server returns are adopted before the queue is
 * read again.
 */
export function useBatchAnswers({ orgId, batchId, refresh, clock, versions }: Options) {
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<AnswerNotice | null>(null);

  const fail = useCallback((key: string, error: unknown, taken: number) => {
    clock.give(taken);
    setErrors((current) => ({ ...current, [key]: failureLine(error, BULK_COPY.card.saveFailed) }));
  }, [clock]);

  const apply = useCallback(async (card: BatchQuestionCardDTO, answer: CardAnswer, productIds: readonly string[]) => {
    const taken = clock.take();
    setBusy(card.key);
    setErrors((current) => ({ ...current, [card.key]: "" }));
    try {
      const products = card.products.filter((p) => productIds.includes(p.productId)).map((p) => ({ productId: p.productId, seenVersion: versions.seen(p.productId, p.version) }));
      const result = await batchApiClient.applyAnswer(orgId, batchId, card.key, answer, products, taken);
      versions.adopt(result.products);
      const changed = namesOf(result.products, PRODUCT_REFUSAL.CHANGED).map(BULK_COPY.card.notApplied);
      const wrong = result.products.some((p) => p.status === "refused" && (p.reason === PRODUCT_REFUSAL.INVALID || p.reason === PRODUCT_REFUSAL.ERROR));
      if (result.applied === 0 && changed.length === 0) {
        setNotice(null);
        if (wrong || result.products.length > 0) setErrors((current) => ({ ...current, [card.key]: BULK_COPY.card.saveFailed }));
      } else {
        setNotice({
          text: result.applied > 0 ? BULK_COPY.card.applied(card.label, labelOf(card, answer), result.applied) : "",
          ...(result.answerId ? { undoId: result.answerId } : {}),
          lines: changed,
        });
      }
      await refresh();
    } catch (error) {
      fail(card.key, error, taken);
    } finally {
      setBusy(null);
    }
  }, [batchId, clock, fail, orgId, refresh, versions]);

  const skip = useCallback(async (card: BatchQuestionCardDTO, productIds: readonly string[]) => {
    const taken = clock.take();
    setBusy(card.key);
    try {
      await batchApiClient.skipAnswer(orgId, batchId, card.key, [...productIds], taken);
      setNotice({ text: BULK_COPY.card.skipped, lines: [] });
      await refresh();
    } catch (error) {
      fail(card.key, error, taken);
    } finally {
      setBusy(null);
    }
  }, [batchId, clock, fail, orgId, refresh]);

  const undo = useCallback(async (answerId: string) => {
    const taken = clock.take();
    setBusy(answerId);
    try {
      const result = await batchApiClient.undoAnswer(orgId, batchId, answerId, taken);
      versions.adopt(result.products);
      const left = result.products.flatMap((p) => (p.status === "refused" ? [p.name?.trim() || BULK_COPY.card.untitled] : []));
      setNotice({ text: left.length > 0 ? BULK_COPY.card.undonePartial(result.undone, left[0]!) : BULK_COPY.card.undone(result.undone), lines: [] });
      await refresh();
    } catch (error) {
      clock.give(taken);
      setNotice({ text: failureLine(error, BULK_COPY.card.undoFailed), undoId: answerId, lines: [] });
    } finally {
      setBusy(null);
    }
  }, [batchId, clock, orgId, refresh, versions]);

  const read = useCallback(async (card: BatchQuestionCardDTO, text: string) => {
    const taken = clock.take();
    try {
      return (await batchApiClient.readAnswer(orgId, batchId, card.key, text, taken)).match;
    } catch (error) {
      clock.give(taken);
      throw error;
    }
  }, [batchId, clock, orgId]);

  return { busy, errors, notice, apply, skip, undo, read, dismiss: () => setNotice(null) };
}

export type BatchAnswers = ReturnType<typeof useBatchAnswers>;
