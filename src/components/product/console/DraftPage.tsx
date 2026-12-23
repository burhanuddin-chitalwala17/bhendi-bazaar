"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CHAT_COPY } from "@/components/listing/chat/chat-copy";
import { Icon } from "@/components/ui/icon";
import { StatusBadge } from "@/components/shared/badges/StatusBadge";
import { PageHeader } from "@/components/shared/page-shell";
import type { PortalNavKey } from "@/components/layout/portal-nav";
import { RemoveDraftSheet } from "@/components/shared/forms/product/RemoveDraftSheet";
import { useRemoveDraft } from "@/components/shared/forms/product/useRemoveDraft";
import { formatCurrency } from "@/lib/format";
import type { SaleItem } from "@server/catalog/product-draft.types";
import { useProducts } from "./useProducts";
import { useProductsBasePath } from "./useProductsBasePath";
import { DRAFT_PAGE_COPY, DRAFTS_LIST_COPY, PRODUCT_CONSOLE_COPY } from "./console-copy";
import { itemName } from "./draft-row";
import type { ProductDetails } from "./types";

const SUMMARY_ROWS = ["photo", "name", "category", "price", "stock", "weight", "description"] as const;

/** A draft's own page (ux.md S6): the Draft badge, what is left, Continue and Remove draft…; never "See it live", Archive or Delete. */
export function DraftPage({ product, missing, madeByTeam, help }: { product: ProductDetails; missing: SaleItem[]; madeByTeam: boolean; help?: PortalNavKey }) {
  const router = useRouter();
  const base = useProductsBasePath();
  const { api } = useProducts();
  const removal = useRemoveDraft(api, () => {
    router.push(base);
    router.refresh();
  });
  const title = product.name.trim() || DRAFTS_LIST_COPY.untitled;
  const empty = DRAFT_PAGE_COPY.notAdded;
  const value: Record<(typeof SUMMARY_ROWS)[number], string> = {
    photo: product.media.some((item) => item.kind === "IMAGE") ? DRAFT_PAGE_COPY.photoAdded : empty,
    name: product.name.trim() || empty,
    category: product.category.name || empty,
    price: product.price > 0 ? formatCurrency(product.price) : empty,
    stock: product.stockLocations.length > 0 ? String(product.stockLocations.reduce((sum, row) => sum + row.quantity, 0)) : empty,
    weight: product.weight > 0 ? DRAFT_PAGE_COPY.weightKg(product.weight) : empty,
    description: product.description.trim() || empty,
  };
  const label: Record<(typeof SUMMARY_ROWS)[number], string> = {
    photo: itemName("photo"),
    name: itemName("name"),
    category: itemName("category"),
    price: itemName("price"),
    stock: itemName("stock"),
    weight: itemName("weight"),
    description: itemName("description"),
  };
  return (
    <div className="space-y-6">
      <PageHeader
        help={help}
        back={{ href: base, label: PRODUCT_CONSOLE_COPY.view.back }}
        title={title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="info">{DRAFTS_LIST_COPY.badge}</StatusBadge>
            <span>{missing.length === 0 ? DRAFTS_LIST_COPY.ready : DRAFT_PAGE_COPY.thingsLeftBefore(missing.length)}</span>
            {madeByTeam && <span className="text-muted-foreground">{DRAFTS_LIST_COPY.madeByTeam}</span>}
          </span>
        }
        actions={
          <>
            <Button type="button" variant="outline" onClick={removal.show}>
              <Icon name="delete" size="sm" />
              {DRAFTS_LIST_COPY.removeDraft}
            </Button>
            <Button asChild variant="outline">
              <Link href={`${base}/${product.id}/chat`} prefetch={false}>
                <Icon name="message" size="sm" />
                {CHAT_COPY.chat}
              </Link>
            </Button>
            <Button asChild>
              <Link href={`${base}/${product.id}/edit`} prefetch={false}>
                <Icon name="edit" size="sm" />
                {DRAFTS_LIST_COPY.continue}
              </Link>
            </Button>
          </>
        }
      />
      <section aria-label={DRAFT_PAGE_COPY.summary} className="rounded-card border border-border bg-card">
        <dl className="divide-y divide-border">
          {SUMMARY_ROWS.map((key) => (
            <div key={key} className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-4">
              <dt className="text-small text-muted-foreground sm:w-40 sm:shrink-0">{label[key]}</dt>
              <dd className="min-w-0 break-words text-small">{value[key]}</dd>
            </div>
          ))}
        </dl>
      </section>
      <RemoveDraftSheet
        open={removal.open}
        onOpenChange={removal.setOpen}
        onRemove={() => removal.remove(product.id)}
        busy={removal.busy}
        error={removal.error}
        refused={removal.refused}
      />
    </div>
  );
}
