"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CARDS_SHOWN, type ListingBatchDTO } from "@server/listing/bulk/batch.types";
import { AcrossCard } from "./AcrossCard";
import { BULK_COPY } from "./bulk-copy";
import { ValueCard, type PickLocation } from "./ValueCard";
import type { BatchAnswers } from "./useBatchAnswers";
import type { ValuePlan } from "./useSelectionValues";

interface Props {
  batch: ListingBatchDTO;
  answers: BatchAnswers;
  locations: readonly PickLocation[];
  onReviewValue: (plan: ValuePlan) => void;
}

/** What an apply or undo just said, with Undo while the server still holds the last apply (Q10). */
function Notice({ batch, answers }: { batch: ListingBatchDTO; answers: BatchAnswers }) {
  const notice = answers.notice;
  if (!notice) return null;
  const canUndo = notice.undoId !== undefined && batch.lastApply?.id === notice.undoId;
  return (
    <div role="status" className="space-y-1 rounded-card border border-border bg-muted p-3">
      {notice.text && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 text-small text-foreground">{notice.text}</p>
          {canUndo && <Button type="button" size="sm" variant="outline" pending={answers.busy === notice.undoId} onClick={() => void answers.undo(notice.undoId!)}>{BULK_COPY.card.undo}</Button>}
        </div>
      )}
      {notice.lines.map((line) => <p key={line} className="text-small text-muted-foreground">{line}</p>)}
    </div>
  );
}

/** B5 and B6's cards above the rows: three show, in the order the server ranked them, then "More questions ({n})". */
export function QueueCards({ batch, answers, locations, onReviewValue }: Props) {
  const [all, setAll] = useState(false);
  const cards = [
    ...batch.valueCards.map((card) => ({ id: `value:${card.field}`, node: <ValueCard key={`value:${card.field}`} card={card} rows={batch.rows} locations={locations} onReview={onReviewValue} /> })),
    ...batch.questionCards.map((card) => ({ id: `ask:${card.key}`, node: <AcrossCard key={`ask:${card.key}`} card={card} answers={answers} /> })),
  ];
  const shown = all ? cards : cards.slice(0, CARDS_SHOWN);
  return (
    <div className="space-y-3">
      <Notice batch={batch} answers={answers} />
      {shown.map((card) => card.node)}
      {cards.length > CARDS_SHOWN && (
        <Button type="button" variant="ghost" size="sm" onClick={() => setAll((open) => !open)}>
          {all ? BULK_COPY.queue.fewerQuestions : BULK_COPY.queue.moreQuestions(cards.length - CARDS_SHOWN)}
        </Button>
      )}
    </div>
  );
}
