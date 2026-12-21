"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CategoryPicker } from "@/components/shared/forms/product/CategoryPicker";
import { DESCRIPTION_CLAMP_CHARS } from "@/components/shared/forms/product/assist-panel";
import { ASSIST_COPY } from "@/components/shared/forms/product/assist-copy";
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

function Editor({ field, start, busy, error, onSave, onCancel }: { field: Exclude<SuggestionField, "categoryId">; start: string; busy: boolean; error: string | null; onSave: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(start);
  const bad = field === "name" && text.trim().length < PRODUCT_NAME_MIN;
  return (
    <div className="space-y-2">
      {field === "name" ? (
        <Input aria-label={LABEL[field]} value={text} onChange={(e) => setText(e.target.value)} />
      ) : (
        <Textarea aria-label={LABEL[field]} value={text} onChange={(e) => setText(e.target.value)} rows={field === "description" ? 5 : 4} />
      )}
      {error && <p role="alert" className="text-small text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" size="sm" className="min-h-10" pending={busy} onClick={() => !bad && text.trim() !== "" && onSave(text)}>{SUGGEST_COPY.saveChange}</Button>
        <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={onCancel}>{SUGGEST_COPY.cancel}</Button>
      </div>
    </div>
  );
}

/**
 * What was written (listing-chat C3 Success, Partial): each field with Change; Name, Description and Key features edit in the
 * card and send a field set, Category opens the category picker. On a product on sale nothing was filled, so each field is
 * offered with Use this. The "not checked yet" count is the server's own (`applied`).
 */
export function SuggestionCard({ result, categories, onSale, onChange, onUse }: Props) {
  const [editing, setEditing] = useState<SuggestionField | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  /** A field the shop changed shows the change, not the first suggestion. */
  const [local, setLocal] = useState<Partial<Record<SuggestionField, string | string[]>>>({});
  const offered = FIELD_ORDER.filter((field) => result.offers[field] !== undefined);
  const noCategory = result.offers.categoryId === undefined;

  const save = async (field: SuggestionField, fields: ChatSetFields, use: boolean) => {
    setBusy(true);
    setError(null);
    const problem = await (use ? onUse(fields) : onChange(fields));
    setBusy(false);
    if (problem) return setError(problem);
    setLocal((now) => ({ ...now, [field]: (fields as Record<string, string | string[]>)[field] }));
    setEditing(null);
  };

  const shown = (field: SuggestionField) => (local[field] ?? (result.offers[field] as string | string[]));

  return (
    <section aria-label={SUGGEST_COPY.wrote} className="space-y-3 rounded-card border border-border bg-card p-4">
      <p className="text-body text-foreground">{noCategory ? SUGGEST_COPY.couldWrite : SUGGEST_COPY.wrote}</p>
      {onSale && <p className="text-small text-muted-foreground">{SUGGEST_COPY.onSale}</p>}
      <dl className="space-y-3">
        {offered.map((field) => {
          const value = shown(field);
          const text = asList(value).join("\n");
          const clamped = field === "description" && text.length > DESCRIPTION_CLAMP_CHARS && !all;
          return (
            <div key={field} className="space-y-1">
              {field !== "categoryId" && <dt className="text-label font-semibold text-foreground">{LABEL[field]}</dt>}
              {editing === field && field !== "categoryId" ? (
                <Editor
                  field={field}
                  start={field === "keyFeatures" ? asList(value).join("\n") : String(value)}
                  busy={busy}
                  error={error}
                  onCancel={() => { setEditing(null); setError(null); }}
                  onSave={(text) => void save(field, field === "keyFeatures" ? { keyFeatures: text.split("\n").map((l) => l.trim()).filter(Boolean) } : ({ [field]: text.trim() } as ChatSetFields), false)}
                />
              ) : (
                <dd className="space-y-1">
                  {field !== "categoryId" && <p className={clamped ? "line-clamp-4 whitespace-pre-line break-words text-body" : "whitespace-pre-line break-words text-body"}>{text}</p>}
                  {clamped && <Button type="button" variant="link" size="sm" className="h-auto min-h-10 p-0" onClick={() => setAll(true)}>{ASSIST_COPY.showAll}</Button>}
                  {field === "categoryId" ? (
                    <CategoryPicker id="chat-category" value={value as string} categories={categories} onChange={(id) => void save("categoryId", { categoryId: id }, onSale)} />
                  ) : onSale ? (
                    <Button type="button" size="sm" variant="outline" className="min-h-10" pending={busy} onClick={() => void save(field, field === "keyFeatures" ? { keyFeatures: asList(value) } : ({ [field]: String(value) } as ChatSetFields), true)}>{SUGGEST_COPY.useThis}</Button>
                  ) : (
                    <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={() => setEditing(field)}>{SUGGEST_COPY.change}</Button>
                  )}
                </dd>
              )}
            </div>
          );
        })}
      </dl>
      {error && editing === null && <p role="alert" className="text-small text-destructive">{error}</p>}
    </section>
  );
}
