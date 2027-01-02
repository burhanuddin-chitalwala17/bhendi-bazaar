"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CategoryPicker } from "@/components/shared/forms/product/CategoryPicker";
import type { SuggestionField } from "@server/catalog/suggestion-marks.types";
import type { SuggestionResultDTO } from "@server/listing/assist.types";
import type { ChatSetFields } from "@server/listing/chat/chat.types";
import { PRODUCT_NAME_MIN } from "@server/catalog/product-text-limits";
import { SUGGEST_COPY } from "./chat-copy";
import type { CategoryOption } from "./chat-categories";

interface Props {
  result: SuggestionResultDTO;
  categories: CategoryOption[];
  onSale: boolean;
  /** Sends a field change as a set; resolves to a message when it was refused. */
  onChange: (fields: ChatSetFields) => Promise<string | null>;
  /** Use this, on a product on sale: the same save, said differently. */
  onUse: (fields: ChatSetFields) => Promise<string | null>;
}

const FIELD_ORDER: SuggestionField[] = ["name", "description", "keyFeatures", "categoryId"];
const LABEL: Record<SuggestionField, string> = { name: SUGGEST_COPY.name, description: SUGGEST_COPY.description, keyFeatures: SUGGEST_COPY.keyFeatures, categoryId: SUGGEST_COPY.category };

const asList = (value: string | string[] | undefined): string[] => (Array.isArray(value) ? value : value ? [value] : []);

/**
 * What was written (listing-chat C3; auto-listing): a short note in the chat, with the category to confirm. The words themselves
 * are checked and changed in the preview, which has an Edit on each part, so the chat holds no second copy with its own buttons.
 * On a product on sale nothing was filled, so each field is still offered here with Use this.
 */
export function SuggestionCard({ result, categories, onSale, onChange, onUse }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offered = FIELD_ORDER.filter((field) => result.offers[field] !== undefined);
  const noCategory = result.offers.categoryId === undefined;
  const [category, setCategory] = useState<string | null>((result.offers.categoryId as string | undefined) ?? null);

  const save = async (fields: ChatSetFields, use: boolean) => {
    setBusy(true);
    setError(null);
    const problem = await (use ? onUse(fields) : onChange(fields));
    setBusy(false);
    if (problem) setError(problem);
    return problem;
  };

  // A failed reading has nothing to offer: no card at all, rather than a heading over nothing.
  if (offered.length === 0) return null;
  return (
    <section aria-label={SUGGEST_COPY.wrote} className="space-y-3 rounded-card border border-border bg-card p-4">
      <p className="text-body text-foreground">{noCategory ? SUGGEST_COPY.couldWrite : SUGGEST_COPY.wrote}</p>
      {onSale && <p className="text-small text-muted-foreground">{SUGGEST_COPY.onSale}</p>}
      {onSale && (
        <dl className="space-y-3">
          {offered.filter((field) => field !== "categoryId").map((field) => {
            const value = result.offers[field] as string | string[];
            return (
              <div key={field} className="space-y-1">
                <dt className="text-label font-semibold text-foreground">{LABEL[field]}</dt>
                <dd className="space-y-1">
                  <p className="line-clamp-4 whitespace-pre-line break-words text-body">{asList(value).join("\n")}</p>
                  <Button type="button" size="sm" variant="outline" className="min-h-10" pending={busy} onClick={() => void save(field === "keyFeatures" ? { keyFeatures: asList(value) } : ({ [field]: String(value) } as ChatSetFields), true)}>{SUGGEST_COPY.useThis}</Button>
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      <CategoryPicker id="chat-category" value={category ?? ""} categories={categories} onChange={(id) => void save({ categoryId: id }, onSale).then((problem) => !problem && setCategory(id))} />
      {error && <p role="alert" className="text-small text-destructive">{error}</p>}
    </section>
  );
}
