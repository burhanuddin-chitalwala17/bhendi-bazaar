"use client";

import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { VALUE_FIELD } from "@server/listing/bulk/batch.types";
import { BULK_COPY } from "./bulk-copy";
import { namesList, rupeesWords } from "./bulk-format";
import { VALUE_PHASE, type SelectionValues } from "./useSelectionValues";

/** B6's confirmation: the read-back of what will be saved to whom, "Yes" to save, "Change" to go back, and every refusal in its own words. */
export function SelectionValueSheet({ values }: { values: SelectionValues }) {
  const { plan, phase, failure, unusual, result } = values;
  if (!plan) return null;
  const done = phase === VALUE_PHASE.DONE;
  const busy = phase === VALUE_PHASE.BUSY;
  const first = plan.lines[0];

  const title = (() => {
    if (done) return result && result.applied > 0 ? BULK_COPY.price.setOn(plan.field === VALUE_FIELD.PRICE ? rupeesWords(first?.amount ?? 0) : BULK_COPY.price.labels[plan.field], result.applied) : BULK_COPY.price.confirmEach;
    if (plan.lines.length > 1) return BULK_COPY.price.confirmEach;
    if (!first) return BULK_COPY.price.confirmEach;
    const names = namesList(first.names);
    if (plan.field === VALUE_FIELD.PRICE) return BULK_COPY.price.confirmPrice(rupeesWords(first.amount), names);
    if (plan.field === VALUE_FIELD.STOCK) return BULK_COPY.price.confirmStock(first.amount, plan.locationName ?? "", names);
    return BULK_COPY.price.confirmWeight(Math.round(first.amount * 1000), names);
  })();

  return (
    <FormDialog open onOpenChange={(open) => { if (!open && !busy) values.close(); }} title={title}>
      <div className="space-y-3">
        {plan.lines.length > 1 && !done && (
          <ul className="space-y-1 text-small text-foreground">
            {plan.lines.map((line) => (
              <li key={line.productIds.join()}>{namesList(line.names)} · {plan.field === VALUE_FIELD.PRICE ? rupeesWords(line.amount) : plan.field === VALUE_FIELD.WEIGHT ? `${Math.round(line.amount * 1000)} g` : line.amount}</li>
            ))}
          </ul>
        )}
        {phase === VALUE_PHASE.UNUSUAL && unusual && (
          <div className="space-y-2" role="alert">
            <p className="text-small text-foreground">
              {unusual.category ? BULK_COPY.price.unusual(rupeesWords(unusual.amount), unusual.category) : BULK_COPY.price.unusualNoCategory(rupeesWords(unusual.amount))}
            </p>
            <Button type="button" variant="outline" onClick={values.close}>{BULK_COPY.price.typeAgain}</Button>
            <Button type="button" onClick={() => void values.confirm()}>{plan.lines.length === 1 ? BULK_COPY.price.yesPrice(rupeesWords(unusual.amount)) : BULK_COPY.price.yes}</Button>
          </div>
        )}
        {failure && <p role="alert" className="text-small text-destructive">{failure}</p>}
        {done && result && result.notOn.length > 0 && <p role="status" className="text-small text-muted-foreground">{BULK_COPY.price.notOn(result.notOn[0]!)}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {done ? (
            <Button type="button" onClick={values.close}>{BULK_COPY.price.close}</Button>
          ) : phase !== VALUE_PHASE.UNUSUAL ? (
            <>
              <Button type="button" variant="outline" onClick={values.close} disabled={false}>{BULK_COPY.price.change}</Button>
              <Button type="button" pending={busy} onClick={() => void values.confirm()}>
                {plan.field === VALUE_FIELD.PRICE && plan.lines.length === 1 && first ? BULK_COPY.price.yesPrice(rupeesWords(first.amount)) : BULK_COPY.price.yes}
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </FormDialog>
  );
}
