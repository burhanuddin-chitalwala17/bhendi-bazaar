"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { VALUE_FIELD, type BatchValueCardDTO, type BatchRowDTO } from "@server/listing/bulk/batch.types";
import { QUESTION_COPY } from "../question-copy";
import { BULK_COPY } from "./bulk-copy";
import { defaultTicked, readAmount } from "./amounts";
import type { ValuePlan } from "./useSelectionValues";

export interface PickLocation {
  id: string;
  name: string;
}

interface Props {
  card: BatchValueCardDTO;
  rows: readonly BatchRowDTO[];
  locations: readonly PickLocation[];
  onReview: (plan: ValuePlan) => void;
}

const BOX_LABEL = { price: BULK_COPY.price.rupeeBox, stock: BULK_COPY.price.stockBox, weight: BULK_COPY.price.weightBox } as const;
const TYPE_IT = { price: BULK_COPY.price.typeIt, stock: BULK_COPY.price.typeStock, weight: BULK_COPY.price.typeWeight } as const;

/** B6's card: price, stock or packed weight asked of several products, set once or one each, always read back before it is saved (R8). */
export function ValueCard({ card, rows, locations, onReview }: Props) {
  const field = card.field;
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(defaultTicked(card.products)));
  const [mode, setMode] = useState<"same" | "each" | null>(null);
  const [text, setText] = useState("");
  const [each, setEach] = useState<Record<string, string>>({});
  const [where, setWhere] = useState(locations.length === 1 ? locations[0]!.id : "");
  const [hint, setHint] = useState<string | null>(null);

  const chosen = card.products.filter((p) => ticked.has(p.productId));
  const needsWhere = field === VALUE_FIELD.STOCK && locations.length > 1;
  const familyName = (productId: string) => rows.find((r) => r.product?.id === productId)?.group.label ?? null;

  const review = () => {
    if (chosen.length === 0) return setHint(QUESTION_COPY.tickOne);
    if (needsWhere && !where) return setHint(BULK_COPY.price.where);
    const versions = Object.fromEntries(chosen.map((p) => [p.productId, p.version]));
    const location = locations.find((l) => l.id === where) ?? null;
    const base = { field, locationId: field === VALUE_FIELD.STOCK ? where || null : null, locationName: location?.name ?? null, versions };
    if (mode === "same") {
      const read = readAmount(field, text);
      if (!read) return setHint(text.trim() === "" ? TYPE_IT[field] : BULK_COPY.price.unreadable);
      const families = new Set(chosen.map((p) => p.familyKey));
      const one = families.size === 1 && !families.has(null);
      onReview({
        ...base,
        lines: [{ productIds: chosen.map((p) => p.productId), names: chosen.map((p) => p.name), amount: read.amount, shown: read.shown }],
        family: one && chosen.length >= 2 ? { name: familyName(chosen[0]!.productId) ?? "", colours: chosen.length } : null,
      });
      return;
    }
    const lines = chosen.map((p) => ({ p, read: readAmount(field, each[p.productId] ?? "") }));
    const bad = lines.find((l) => !l.read);
    if (bad) return setHint((each[bad.p.productId] ?? "").trim() === "" ? TYPE_IT[field] : BULK_COPY.price.unreadable);
    onReview({ ...base, lines: lines.map(({ p, read }) => ({ productIds: [p.productId], names: [p.name], amount: read!.amount, shown: read!.shown })), family: null });
  };

  const label = BULK_COPY.price.labels[field];
  return (
    <section className="space-y-3 rounded-card border border-border bg-card p-4" aria-label={label}>
      <h3 className="text-label font-semibold text-foreground">{BULK_COPY.price.askedOf(label, card.products.length)}</h3>
      <ul className="space-y-0.5" aria-label={BULK_COPY.price.ofProducts}>
        {card.products.map((p) => (
          <li key={p.productId} className="space-y-1">
            <Checkbox
              label={p.name?.trim() || BULK_COPY.card.untitled}
              checked={ticked.has(p.productId)}
              onChange={() => {
                setHint(null);
                setTicked((current) => {
                  const next = new Set(current);
                  if (next.has(p.productId)) next.delete(p.productId);
                  else next.add(p.productId);
                  return next;
                });
              }}
            />
            {mode === "each" && ticked.has(p.productId) && (
              <Input aria-label={`${BOX_LABEL[field]}: ${p.name?.trim() || BULK_COPY.card.untitled}`} inputMode="decimal" className="max-w-40" value={each[p.productId] ?? ""} onChange={(e) => { setHint(null); setEach((current) => ({ ...current, [p.productId]: e.target.value })); }} />
            )}
          </li>
        ))}
      </ul>
      {needsWhere && (
        <label className="block space-y-1 text-small text-foreground">
          <span>{BULK_COPY.price.where}</span>
          <Select value={where} onChange={(e) => { setHint(null); setWhere(e.target.value); }}>
            <option value="" />
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </Select>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={mode === "same" ? "default" : "outline"} aria-pressed={mode === "same"} className="min-h-10" onClick={() => { setHint(null); setMode("same"); }}>
          {field === VALUE_FIELD.PRICE ? BULK_COPY.price.same : BULK_COPY.price.sameStock}
        </Button>
        <Button type="button" size="sm" variant={mode === "each" ? "default" : "outline"} aria-pressed={mode === "each"} className="min-h-10" onClick={() => { setHint(null); setMode("each"); }}>
          {BULK_COPY.price.each}
        </Button>
      </div>
      {mode === "same" && <Input aria-label={BOX_LABEL[field]} inputMode="decimal" className="max-w-40" value={text} onChange={(e) => { setHint(null); setText(e.target.value); }} />}
      {hint && <p role="status" className="text-small text-muted-foreground">{hint}</p>}
      {mode && <Button type="button" onClick={review}>{BULK_COPY.price.review}</Button>}
    </section>
  );
}
