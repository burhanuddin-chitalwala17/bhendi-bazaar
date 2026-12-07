"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { ResponsivePicker } from "@/components/shared/overlays/responsive-picker";
import { useDebouncedSearch } from "@/hooks/core/useDebouncedSearch";
import { productSearchApiClient } from "@/components/promotions/productSearchApiClient";
import { POST_PRODUCTS_MAX } from "@server/social/post.types";
import { COMPOSER_COPY } from "./social-copy";
import type { PostProduct } from "./usePostDraft";

interface PostProductsFieldProps {
  value: PostProduct[];
  onChange: (next: PostProduct[]) => void;
  /** The shop's own product search (the promotions picker's, scoped by its route). */
  searchPath: string;
  /** The first page, read on the server, so the picker is not empty on arrival. */
  initial: PostProduct[];
  error?: string;
}

/** Products (ux.md "Products"; R6): up to 10 as chips, picked from a search with recent products first. */
export function PostProductsField({ value, onChange, searchPath, initial, error }: PostProductsFieldProps) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const search = useDebouncedSearch(term, (query, signal) => productSearchApiClient.search(searchPath, query, signal), {
    skipEmpty: true,
    dependencies: [searchPath],
  });
  const results = term ? (search.data?.products ?? []) : initial;
  const picked = new Set(value.map((p) => p.id));

  const toggle = (product: PostProduct) =>
    onChange(picked.has(product.id) ? value.filter((p) => p.id !== product.id) : value.length < POST_PRODUCTS_MAX ? [...value, product] : value);

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((product) => (
            <li key={product.id}>
              <Button type="button" size="sm" variant="outline" aria-label={COMPOSER_COPY.removeProduct(product.name)} onClick={() => toggle(product)}>
                {product.name}
                <Icon name="close" className="ml-1" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ResponsivePicker
        open={open}
        onOpenChange={setOpen}
        title={COMPOSER_COPY.productsTitle}
        className="w-96"
        trigger={
          <Button type="button" size="sm" variant="outline">
            <Icon name="add" className="mr-1" />
            {COMPOSER_COPY.addProducts}
          </Button>
        }
      >
        <div className="space-y-3">
          <Input value={term} onChange={(event) => setTerm(event.target.value)} placeholder={COMPOSER_COPY.productsTitle} aria-label={COMPOSER_COPY.productsTitle} />
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {results.map((product) => (
              <Checkbox key={product.id} label={product.name} checked={picked.has(product.id)} onChange={() => toggle(product)} />
            ))}
          </div>
          <div className="flex justify-end">
            <Button type="button" onClick={() => setOpen(false)}>
              {COMPOSER_COPY.productsDone}
            </Button>
          </div>
        </div>
      </ResponsivePicker>
      {value.length >= POST_PRODUCTS_MAX && <p className="text-small text-muted-foreground">{COMPOSER_COPY.productsMax}</p>}
      {error && <p className="text-small text-destructive">{error}</p>}
    </div>
  );
}
