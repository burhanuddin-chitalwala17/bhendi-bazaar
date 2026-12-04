"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { CampaignProductDTO } from "@server/campaigns/campaign.types";
import { MAX_MESSAGE_PRODUCTS } from "@server/campaigns/campaigns.types";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";

interface CampaignProductsProps {
  products: CampaignProductDTO[];
  value: string[];
  onChange: (next: string[]) => void;
  error?: string;
}

/** The editor's Products (ux.md journey 1): 1 to 30 from the shop's WhatsApp catalogue (whatsapp-campaigns Q23). */
export function CampaignProducts({ products, value, onChange, error }: CampaignProductsProps) {
  const picked = new Set(value);
  const full = picked.size >= MAX_MESSAGE_PRODUCTS;
  // A picked product since deleted from the shop has no row to untick.
  const shown = new Set(products.map((p) => p.id));
  const missing = value.filter((id) => !shown.has(id));
  const clearMissing = missing.length > 0 && (
    <Button type="button" variant="outline" size="sm" onClick={() => onChange(value.filter((id) => shown.has(id)))}>
      {CAMPAIGNS_UI_COPY.removeMissing(missing.length)}
    </Button>
  );
  if (products.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-small text-muted-foreground">{CAMPAIGNS_UI_COPY.noCatalogue}</p>
        {clearMissing}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {clearMissing}
      <p className="text-small text-muted-foreground tabular-nums">{CAMPAIGNS_UI_COPY.productsPicked(picked.size, MAX_MESSAGE_PRODUCTS)}</p>
      <div className="max-h-72 overflow-y-auto rounded-field border border-border px-3">
        {products.map((p) => (
          <Checkbox
            key={p.id}
            label={p.name}
            description={p.onWhatsApp ? undefined : CAMPAIGNS_UI_COPY.productGone}
            checked={picked.has(p.id)}
            disabled={!picked.has(p.id) && (full || !p.onWhatsApp)}
            onChange={(e) => onChange(e.target.checked ? [...value, p.id] : value.filter((id) => id !== p.id))}
          />
        ))}
      </div>
      {error && (
        <p role="alert" className="text-small text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
