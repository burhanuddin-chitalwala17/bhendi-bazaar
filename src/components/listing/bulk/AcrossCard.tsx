"use client";

import { useMemo, useState } from "react";
import { QuestionCard, type CardAnswer } from "@/components/listing/QuestionCard";
import { FEATURE } from "@/components/subscriptions/features";
import type { BatchQuestionCardDTO } from "@server/listing/bulk/batch.types";
import { BULK_COPY } from "./bulk-copy";
import type { BatchAnswers } from "./useBatchAnswers";

/** One cross-product question in the queue (B5): the shared card in its across-products mode, wired to this batch's answers. */
export function AcrossCard({ card, answers }: { card: BatchQuestionCardDTO; answers: BatchAnswers }) {
  const ids = useMemo(() => card.products.map((p) => p.productId), [card.products]);
  const [value, setValue] = useState<CardAnswer | null>(null);
  // Ticks are the shop's; a product that joins the card later (its draft was just made) is ticked when it appears.
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const ticked = useMemo(() => new Set(ids.filter((id) => !unticked.has(id))), [ids, unticked]);
  const toggle = (id: string) => setUnticked((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  return (
    <QuestionCard
      question={{ key: card.key, label: card.label, answer: card.answer, unit: card.unit, options: card.options }}
      title={BULK_COPY.card.askedOf(card.label, card.products.length)}
      value={value}
      onValue={setValue}
      products={{ items: card.products.map((p) => ({ id: p.productId, name: p.name })), ticked, onToggle: toggle, untitled: BULK_COPY.card.untitled }}
      other={{ read: async (text) => answers.read(card, text), feature: FEATURE.AI_LISTING }}
      onNotSure={() => void answers.skip(card, [...ticked])}
      applyLabel={BULK_COPY.card.apply(ticked.size)}
      busy={answers.busy === card.key}
      onApply={() => value !== null && void answers.apply(card, value, [...ticked])}
      error={answers.errors[card.key] || null}
    />
  );
}
