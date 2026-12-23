"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResponsivePicker } from "@/components/shared/overlays/responsive-picker";
import { FormField } from "../FormField";
import { CATEGORY_PICKER_COPY } from "./product-copy";

interface CategoryOption {
  id: string;
  name: string;
  parentId?: string | null;
}

const RECENT_KEY = "product-form-recent-categories";
const RECENT_LIMIT = 4;

/** Storage can be absent or refuse (private window); recent picks are a convenience, never state. */
function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as string[]).filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function writeRecent(ids: string[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(ids));
  } catch {
    // Nothing to do: the next pick simply is not remembered.
  }
}

/** "Clothing › Abaya": the path a shop recognises, since two leaves may share a name. */
function pathOf(category: CategoryOption, byId: Map<string, CategoryOption>): string {
  const names: string[] = [];
  const seen = new Set<string>();
  let node: CategoryOption | undefined = category;
  while (node && !seen.has(node.id)) {
    seen.add(node.id);
    names.unshift(node.name);
    node = node.parentId ? byId.get(node.parentId) : undefined;
  }
  return names.join(" › ");
}

/** The path a category is shown under, for a sentence that names one ("Clothing › Abaya"). */
export function categoryPathOf(id: string, categories: CategoryOption[]): string {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const found = byId.get(id);
  return found ? pathOf(found, byId) : "";
}

/** The category, chosen from a searchable sheet with recent picks first (product-form ux "Many items"). */
export function CategoryPicker({
  value,
  onChange,
  categories,
  error,
  id,
  labelAside,
  hint,
  openRequest = false,
  onOpened,
}: {
  value: string;
  onChange: (id: string) => void;
  categories: CategoryOption[];
  error?: string;
  id: string;
  /** "Written for you" beside the label (ai-listing-assist W3). */
  labelAside?: ReactNode;
  /** A line under the field: "We couldn't tell the category. Pick one." */
  hint?: string;
  /** Opens the picker once, as a partial suggestion asks (programme Q45). */
  openRequest?: boolean;
  onOpened?: () => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!openRequest) return;
    setOpen(true);
    onOpened?.();
  }, [openRequest, onOpened]);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>(() => (typeof window === "undefined" ? [] : readRecent()));

  const byId = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const options = useMemo(
    () => categories.map((category) => ({ id: category.id, path: pathOf(category, byId) })),
    [byId, categories],
  );
  const needle = query.trim().toLowerCase();
  const matches = needle ? options.filter((option) => option.path.toLowerCase().includes(needle)) : options;
  const recentOptions = needle
    ? []
    : recent.map((rid) => options.find((option) => option.id === rid)).filter((option) => !!option);
  const selected = options.find((option) => option.id === value);

  const choose = (choice: string) => {
    onChange(choice);
    const next = [choice, ...recent.filter((rid) => rid !== choice)].slice(0, RECENT_LIMIT);
    setRecent(next);
    writeRecent(next);
    setOpen(false);
    setQuery("");
  };

  const row = (option: { id: string; path: string }) => (
    <Button
      key={option.id}
      type="button"
      variant={option.id === value ? "secondary" : "ghost"}
      className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left"
      onClick={() => choose(option.id)}
    >
      {option.path}
    </Button>
  );

  return (
    <FormField id={id} label={CATEGORY_PICKER_COPY.category} required error={error} hint={hint} labelAside={labelAside}>
      <ResponsivePicker
        open={open}
        onOpenChange={setOpen}
        title={CATEGORY_PICKER_COPY.category}
        className="w-80"
        trigger={
          <Button
            id={id}
            type="button"
            variant="outline"
            data-assist-field="categoryId"
            aria-invalid={!!error}
            className="h-auto min-h-10 w-full justify-between whitespace-normal py-2 text-left"
          >
            <span className={selected ? "text-foreground" : "text-muted-foreground"}>
              {selected?.path ?? CATEGORY_PICKER_COPY.placeholder}
            </span>
            <Icon name="expand" />
          </Button>
        }
      >
        <div className="relative">
          <Icon name="search" tone="muted" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={CATEGORY_PICKER_COPY.searchCategories}
            aria-label={CATEGORY_PICKER_COPY.searchCategories}
            className="pl-9"
          />
        </div>
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {recentOptions.length > 0 && (
            <>
              <p className="px-1 pt-1 text-xs text-muted-foreground">{CATEGORY_PICKER_COPY.recent}</p>
              {recentOptions.map(row)}
              <p className="px-1 pt-2 text-xs text-muted-foreground">{CATEGORY_PICKER_COPY.allCategories}</p>
            </>
          )}
          {matches.length === 0 ? (
            <p className="px-1 py-2 text-sm text-muted-foreground">No category matches &ldquo;{query.trim()}&rdquo;</p>
          ) : (
            matches.map(row)
          )}
        </div>
      </ResponsivePicker>
    </FormField>
  );
}
