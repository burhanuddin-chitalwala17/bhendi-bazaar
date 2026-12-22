"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CategoryPicker } from "@/components/shared/forms/product/CategoryPicker";
import { SALE_ITEM, type SaleItem } from "@server/catalog/product-draft.types";
import { PRODUCT_NAME_MIN } from "@server/catalog/product-text-limits";
import type { ChatSetFields } from "@server/listing/chat/chat.types";
import { SUGGEST_COPY } from "./chat-copy";
import type { CategoryOption } from "./chat-categories";

interface Props {
  item: SaleItem;
  categories: CategoryOption[];
  /** Sends the answer as a set; resolves to the reason it was refused, if it was. */
  onSave: (fields: ChatSetFields) => Promise<string | null>;
}

/**
 * The sale minimum's open items the chat asks itself (C3 "What is it?", Q12): the category with its picker, a name and a
 * description typed and taken as written. No model is called, so these work with the feature off. A typed answer is a set
 * like any other.
 */
export function MinimumCard({ item, categories, onSave }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fields: ChatSetFields) => {
    setBusy(true);
    setError(null);
    const problem = await onSave(fields);
    setBusy(false);
    if (problem) setError(problem);
    else setText("");
  };

  if (item === SALE_ITEM.CATEGORY) {
    return (
      <section aria-label={SUGGEST_COPY.whatIsIt} className="space-y-3 rounded-card border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <h3 className="text-label font-semibold text-foreground">{SUGGEST_COPY.whatIsIt}</h3>
          <Badge variant="secondary">{SUGGEST_COPY.neededFirst}</Badge>
        </div>
        <CategoryPicker id="chat-what-is-it" value="" categories={categories} onChange={(id) => void run({ categoryId: id })} />
        {error && <p role="alert" className="text-small text-destructive">{error}</p>}
      </section>
    );
  }
  const name = item === SALE_ITEM.NAME;
  const label = name ? SUGGEST_COPY.nameMyself : SUGGEST_COPY.describeMyself;
  const ready = name ? text.trim().length >= PRODUCT_NAME_MIN : text.trim().length > 0;
  return (
    <section aria-label={label} className="space-y-3 rounded-card border border-border bg-card p-4">
      <h3 className="text-label font-semibold text-foreground">{label}</h3>
      {name ? <Input aria-label={label} value={text} onChange={(e) => setText(e.target.value)} /> : <Textarea aria-label={label} value={text} onChange={(e) => setText(e.target.value)} rows={4} />}
      {error && <p role="alert" className="text-small text-destructive">{error}</p>}
      <Button type="button" pending={busy} className="min-h-10" onClick={() => ready && void run(name ? { name: text.trim() } : { description: text.trim() })}>{SUGGEST_COPY.saveChange}</Button>
    </section>
  );
}
