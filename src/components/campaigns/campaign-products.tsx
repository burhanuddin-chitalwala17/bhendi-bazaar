"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { LoadMore } from "@/components/shared/load-more";
import type { CampaignProductDTO } from "@server/campaigns/campaign.types";
import { MAX_MESSAGE_PRODUCTS } from "@server/campaigns/campaigns.types";
import { productRows } from "./campaign-view";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";
import { PRODUCT_SEARCH_MAX_LENGTH } from "@/lib/validation/schemas/campaign.schema";
import { useCampaignProductSearch, useKnownProducts } from "./useCampaignProductSearch";

interface CampaignProductsProps {
  orgId: string;
  products: CampaignProductDTO[];
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}

/** The editor's Products (ux.md journey 1): 1 to 30 from the shop's WhatsApp catalogue, newest first or searched (Q23, Q24). */
export function CampaignProducts({ orgId, products, value, onChange, error }: CampaignProductsProps) {
  const search = useCampaignProductSearch(orgId);
  const { known, learn } = useKnownProducts(products);
  const picked = new Set(value);
  const full = picked.size >= MAX_MESSAGE_PRODUCTS;
  // A picked product since deleted from the shop has no row to untick.
  const missing = value.filter((id) => !known.has(id));
  const rows = productRows(value, known, products, search.results);
  const toggle = (product: CampaignProductDTO, on: boolean) => {
    if (on) learn(product);
    onChange(on ? [...value, product.id] : value.filter((id) => id !== product.id));
  };

  if (products.length === 0 && value.length === 0) return <p className="text-small text-muted-foreground">{CAMPAIGNS_UI_COPY.noCatalogue}</p>;
  return (
    <div className="space-y-2">
      {missing.length > 0 && (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(value.filter((id) => known.has(id)))}>
          {CAMPAIGNS_UI_COPY.removeMissing(missing.length)}
        </Button>
      )}
      <Input
        type="search"
        maxLength={PRODUCT_SEARCH_MAX_LENGTH}
        value={search.term}
        onChange={(event) => search.setTerm(event.target.value)}
        placeholder={CAMPAIGNS_UI_COPY.searchProducts}
        aria-label={CAMPAIGNS_UI_COPY.searchProducts}
      />
      <p aria-live="polite" className="text-small text-muted-foreground tabular-nums">
        {search.error ??
          (search.searching
            ? CAMPAIGNS_UI_COPY.searchingProducts
            : search.results?.length === 0
              ? CAMPAIGNS_UI_COPY.noProductMatch
              : CAMPAIGNS_UI_COPY.productsPicked(picked.size, MAX_MESSAGE_PRODUCTS))}
      </p>
      <div className="max-h-72 overflow-y-auto rounded-field border border-border px-3">
        {rows.map((p) => (
          <Checkbox
            key={p.id}
            label={p.name}
            description={p.onWhatsApp ? undefined : CAMPAIGNS_UI_COPY.productGone}
            checked={picked.has(p.id)}
            disabled={!picked.has(p.id) && (full || !p.onWhatsApp)}
            onChange={(e) => toggle(p, e.target.checked)}
          />
        ))}
        {search.results && search.results.length > 0 && (
          <LoadMore onMore={search.loadMore} done={search.done} loading={search.loadingMore} error={search.moreError} count={search.results.length} noun={CAMPAIGNS_UI_COPY.productsNoun} />
        )}
      </div>
      {error && (
        <p role="alert" className="text-small text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
