"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NUMBERS_COPY } from "@/components/listing/chat/chat-copy";
import { DEVICE_SENTENCE, sentenceFor } from "@/components/listing/chat/chat-sentences-copy";
import { showRupees } from "@/components/listing/chat/chat-numbers";
import { CHAT_LANGUAGE, CHAT_MESSAGE } from "@server/listing/chat/chat.types";
import { HEARD, type HeardRow } from "./heard-numbers";
import { HOLD, type HeardNumbersState } from "./useHeardNumbers";
import { VOICE_COPY } from "./voice-copy";

const label = (row: HeardRow, place: string | null) =>
  row.kind === HEARD.PRICE ? NUMBERS_COPY.pricePiece : row.kind === HEARD.STOCK ? (place ? NUMBERS_COPY.stockAt(place) : VOICE_COPY.inStock) : NUMBERS_COPY.weight;

const figure = (row: HeardRow) => (row.kind === HEARD.PRICE ? showRupees(row.figure) : row.kind === HEARD.STOCK ? NUMBERS_COPY.pieces(row.figure) : NUMBERS_COPY.grams(row.figure));

/**
 * "We heard some numbers — check them:" (voice-input V4): one row for each number a note held, built from the chat's numbers
 * card words. Yes writes the figure into the form's field; Type it and Change leave the field to the shop. Nothing is
 * filled until then (programme Q18). It renders; `useHeardNumbers` holds the state.
 */
export function HeardNumbers({ state, category }: { state: HeardNumbersState; /** The product's category in words, for "unusual for {category}"; none yet reads "this kind of product". */ category?: string }) {
  const { heard } = state;
  if (!heard) return null;
  const price = heard.rows.find((r) => r.kind === HEARD.PRICE);
  const x = price ? showRupees(price.figure) : "";
  const stock = heard.rows.find((r) => r.kind === HEARD.STOCK);
  const inSet = !!price && price.count !== null;

  return (
    <section aria-label={VOICE_COPY.heardTitle} className="space-y-3 rounded-field border border-border bg-muted/40 p-3" data-testid="heard-numbers">
      {heard.rows.length > 0 && <h4 role="status" className="text-label font-semibold text-foreground">{VOICE_COPY.heardTitle}</h4>}
      {heard.twoPrices && (
        <div role="status" className="flex items-center justify-between gap-3">
          <p className="text-small text-foreground">{VOICE_COPY.twoPrices(showRupees(heard.twoPrices[0]), showRupees(heard.twoPrices[1]))}</p>
          <Button type="button" size="sm" variant="ghost" className="min-h-11 shrink-0" onClick={state.dismiss}>{VOICE_COPY.close}</Button>
        </div>
      )}
      {inSet && price && state.packOf && (
        <div role="group" aria-label={NUMBERS_COPY.setOrEach(x, price.count ?? 0)} className="space-y-2">
          <p className={state.hold === HOLD.SET ? "text-body font-medium text-destructive" : "text-body text-foreground"}>{NUMBERS_COPY.setOrEach(x, price.count ?? 0)}</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant={state.as === "set" ? "default" : "outline"} aria-pressed={state.as === "set"} className="h-auto min-h-11 flex-1 whitespace-normal py-2" onClick={() => state.chooseSet("set")}>{NUMBERS_COPY.asSet(x, price.count ?? 0)}</Button>
            <Button type="button" variant={state.as === "each" ? "default" : "outline"} aria-pressed={state.as === "each"} className="h-auto min-h-11 flex-1 whitespace-normal py-2" onClick={() => state.chooseSet("each")}>{NUMBERS_COPY.asEach(x)}</Button>
          </div>
        </div>
      )}
      {inSet && price && !state.packOf && (
        <div className="space-y-1">
          <p className="text-body text-foreground">{NUMBERS_COPY.asEach(x)}</p>
          <p className="text-small text-muted-foreground">{CHAT_MESSAGE.NO_PACK_OF}</p>
        </div>
      )}
      {stock && state.places.length > 1 && (
        <div className="space-y-2">
          <p className={state.hold === HOLD.PLACE ? "text-label font-semibold text-destructive" : "text-label font-semibold text-foreground"}>{NUMBERS_COPY.whereKept}</p>
          <div className="flex flex-wrap gap-2">
            {state.places.map((p) => (
              <Button key={p.id} type="button" size="sm" variant={state.place?.id === p.id ? "default" : "outline"} aria-pressed={state.place?.id === p.id} className="min-h-11" onClick={() => state.choosePlace(p.id)}>{p.name}</Button>
            ))}
          </div>
        </div>
      )}
      <ul className="space-y-2">
        {heard.rows.map((row) => (
          <li key={row.kind} className="flex items-center justify-between gap-3">
            <span className="min-w-0 break-words text-body">
              {label(row, row.kind === HEARD.STOCK && state.places.length > 1 ? (state.place?.name ?? null) : null)} · <span className="font-medium">{figure(row)}</span>
            </span>
            <span className="flex shrink-0 gap-1">
              <Button type="button" size="sm" className="min-h-11" onClick={() => state.yes(row)}>{NUMBERS_COPY.yes}</Button>
              <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => state.leave(row.kind)}>{row.kind === HEARD.PRICE ? NUMBERS_COPY.typeIt : NUMBERS_COPY.change}</Button>
            </span>
          </li>
        ))}
      </ul>
      {state.unusual && (
        <div className="space-y-2">
          <p role="alert" className="text-small text-destructive">{sentenceFor(DEVICE_SENTENCE.UNUSUAL, CHAT_LANGUAGE.EN, { x: showRupees(state.unusual.figure), category: category || NUMBERS_COPY.unusualGeneric })}</p>
          <div className="flex items-center gap-2">
            <Input aria-label={NUMBERS_COPY.priceBox} className="min-h-11" inputMode="decimal" placeholder={NUMBERS_COPY.typeRupees} value={state.unusual.typed} onChange={(e) => state.typeUnusual(e.target.value)} />
            <Button type="button" size="sm" className="min-h-11" onClick={state.confirmTyped}>{NUMBERS_COPY.yes}</Button>
          </div>
        </div>
      )}
    </section>
  );
}
