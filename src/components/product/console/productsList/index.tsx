"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PageTabs } from "@/components/shared/page-tabs";
import { LockedSheet } from "@/components/subscriptions/locked-sheet";
import { useShopPlan } from "@/components/subscriptions/plan-context";
import { SelectionBar } from "@/components/shared/selection-bar";
import { BULK_ACTION, type BulkAction } from "@server/catalog/product-bulk.types";
import { BulkActionDialog, type BulkLocation, type BulkMarketplace, type BulkTarget } from "../bulk/BulkActionDialog";
import { BULK_COPY } from "../bulk/bulk-copy";
import { ProductsFilters } from "./components/ProductsFilters";
import { ProductsTable } from "./components/ProductsTable";
import { productTabs, type ProductTabKey } from "./product-tabs";
import { useRefreshOnFocus } from "@/hooks/core/useRefreshOnFocus";
import { useProducts } from "../useProducts";
import type { ProductStats, ProductFilters, ProductListResult } from "../types";
import { useProductsBasePath } from "@/components/product/console/useProductsBasePath";
import type { ChannelSummaryRow } from "@server/listing/channel-readiness.service";
import { CHANNEL_LABELS, type Channel } from "@server/shared/channels";
import type { ProductListScope } from "@/lib/validation/schemas/product-list.schema";
import { ChannelFilterNote, ChannelPills } from "./components/ChannelFilter";
import { CHANNEL_FILTER } from "./channel-filter-copy";
import { PRODUCT_CONSOLE_COPY } from "../console-copy";
import { DRAFTS_LIST_COPY, PRODUCTS_LIST_EMPTY_COPY } from "@/components/product/console/console-copy";
import { RemoveDraftSheet } from "@/components/shared/forms/product/RemoveDraftSheet";
import { useRemoveDraft } from "@/components/shared/forms/product/useRemoveDraft";
import { CarryOnNotice } from "@/components/shared/forms/product/CarryOnNotice";
import { FEATURE } from "@/components/subscriptions/features";
import { BatchLine } from "@/components/listing/bulk/BatchLine";
import type { BatchLineDTO } from "@server/listing/bulk/batch.types";

interface ProductsContainerProps {
  readOnly?: boolean;
  initialData: ProductListResult;
  initialStats: ProductStats;
  initialFilters: ProductFilters;
  categories: Array<{ id: string; name: string }>;
  /** The shop's pickup addresses, for the bulk stock editor; without them Stock is not offered. */
  locations?: BulkLocation[];
  /** Marketplaces the shop is connected to, for "Send to marketplace". */
  marketplaces?: BulkMarketplace[];
  /** Where PRODUCTS_LIST_EMPTY_COPY.add goes from an empty list; absent on the read-only views. */
  addHref?: string;
  /** Each channel the shop sells on and how much of the catalogue it would take (Q35); absent off the shop's own page. */
  channelRows?: readonly ChannelSummaryRow[];
  /** The shop's Channels page, for "Where you sell". */
  channelsHref?: string;
  /** B9: the open batch's line, above the Drafts rows (bulk-photo-drop). */
  batchLine?: BatchLineDTO | null;
}

// Filter fields whose URL param is named differently — the pages read the short names.
const URL_PARAM_FOR: Partial<Record<keyof ProductFilters, string>> = {
  categoryId: "category",
  sortBy: "sort",
  sortOrder: "order",
  wishlistedOnly: "wishlisted",
  notReadyOn: "channel",
};

/** The default shelf is on sale, so it stays out of the URL. */
const DEFAULT_SHELF = "on_sale";

export function ProductsContainer({
  initialData,
  initialStats,
  initialFilters,
  categories,
  readOnly = false,
  locations,
  marketplaces = [],
  addHref,
  channelRows = [],
  channelsHref,
  batchLine = null,
}: ProductsContainerProps) {
  const productsBasePath = useProductsBasePath();
  // A shelf changed on another device shows its newer state when the tab is back (ux.md S1 Stale).
  useRefreshOnFocus();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // "Select all" (Q35): every product the filters match, past this page. The server finds them.
  const [allMatching, setAllMatching] = useState(false);
  const [bulk, setBulk] = useState<BulkAction | null>(null);
  // What the open action works on, held as picked: the result still names them once the selection clears.
  const [targets, setTargets] = useState<BulkTarget[]>([]);
  const [isPending, startTransition] = useTransition();
  // Optimistic state, adopted from the server on every navigation.
  const [data, setData] = useState(initialData);
  const [stats, setStats] = useState(initialStats);
  // Adopt new server data during render, not in an effect — no cascading render.
  const [syncedFrom, setSyncedFrom] = useState(initialData);
  if (initialData !== syncedFrom) {
    setSyncedFrom(initialData);
    setData(initialData);
    setStats(initialStats);
    // Another page or filter: what was picked is no longer on screen.
    if (!bulk) {
      setSelected(new Set());
      setAllMatching(false);
    }
  }
  const { api, deleteProduct, setProductArchived } = useProducts({
    onSuccess: () => {
      router.refresh();
    },
  });
  // Remove draft (ux.md S5): one sheet for the shelf; the row it names is dropped on success and the counts follow.
  const [removing, setRemoving] = useState<string | null>(null);
  const removal = useRemoveDraft(api, () => {
    const id = removing;
    if (id) {
      setData((prev) => ({ ...prev, products: prev.products.filter((p) => p.id !== id) }));
      setStats((prev) => ({ ...prev, draftProducts: Math.max(0, prev.draftProducts - 1) }));
    }
    setRemoving(null);
    router.refresh();
  });
  // Filters live in the URL, so the server renders the page.
  const updateFilters = (newFilters: Partial<ProductFilters>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(newFilters).forEach(([key, value]) => {
      const param = URL_PARAM_FOR[key as keyof ProductFilters] ?? key;
      if (key === "shelf" && value === DEFAULT_SHELF) {
        params.delete(param);
      } else if (value) {
        params.set(param, String(value));
      } else {
        params.delete(param);
      }
    });
    // Reset to page 1 on filter change
    if (Object.keys(newFilters).some((k) => k !== "page")) {
      params.set("page", "1");
    }
    startTransition(() => {
      router.push(`${productsBasePath}?${params.toString()}`);
    });
  };
  // Optimistic delete. The row leaves the list either way: a delete removes it, and
  // an archive takes it off the on-sale shelf this list is showing.
  const handleDelete = async (id: string) => {
    setData((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== id),
    }));
    setStats((prev) => ({ ...prev, totalProducts: prev.totalProducts - 1 }));
    try {
      await deleteProduct(id);
    } catch (error) {
      // Revert on error
      setData(initialData);
      setStats(initialStats);
      throw error;
    }
  };

  /**
   * Archive and restore, optimistically. The row is dropped rather than re-flagged
   * whenever it no longer belongs on the shelf being shown — which is every shelf but
   * `all`, where it stays and only its badge changes.
   */
  const handleSetArchived = async (id: string, archived: boolean) => {
    const shelf = initialFilters.shelf ?? DEFAULT_SHELF;
    const stillBelongs = shelf === "all";
    setData((prev) => ({
      ...prev,
      products: stillBelongs
        ? prev.products.map((p) =>
            p.id === id
              ? { ...p, archivedAt: archived ? new Date() : null }
              : p,
          )
        : prev.products.filter((p) => p.id !== id),
    }));

    try {
      await setProductArchived(id, archived);
    } catch (error) {
      setData(initialData);
      setStats(initialStats);
      throw error;
    }
  };
  const tabs = productTabs(pathname, searchParams, stats);
  const current: ProductTabKey = initialFilters.shelf === "archived"
    ? "archived"
    : initialFilters.shelf === "drafts"
      ? "drafts"
      : initialFilters.lowStock
        ? "low"
        : initialFilters.outOfStock
          ? "out"
          : "on_sale";
  const onDrafts = current === "drafts";
  const picked = data.products.filter((p) => selected.has(p.id));
  const total = data.pagination.total;
  const pageAllPicked = picked.length > 0 && picked.length === data.products.length;
  const clearSelection = () => {
    setSelected(new Set());
    setAllMatching(false);
  };
  const matching: { scope: ProductListScope; count: number } | undefined = allMatching
    ? { scope: scopeOf(initialFilters), count: total }
    : undefined;
  // Sending to a marketplace is part of Channels: kept in the menu, it explains the plan when locked (feature-access Q29).
  const plan = useShopPlan();
  const [planSheet, setPlanSheet] = useState(false);
  // Stock is entered per product and location, so it is offered only for the rows on screen.
  const actions = [
    BULK_ACTION.PRICE,
    ...(locations && !allMatching ? [BULK_ACTION.STOCK] : []),
    BULK_ACTION.ARCHIVE,
    BULK_ACTION.SEND,
  ].map((action) => ({
    label: BULK_COPY.actionLabel[action],
    onClick: () => {
      if (action === BULK_ACTION.SEND && !plan.features.channels) return setPlanSheet(true);
      setTargets(picked);
      setBulk(action);
    },
  }));

  const channelHref = (channel: Channel | undefined) => {
    const params = new URLSearchParams(searchParams.toString());
    if (channel) params.set(URL_PARAM_FOR.notReadyOn!, channel);
    else params.delete(URL_PARAM_FOR.notReadyOn!);
    params.delete("page");
    return `${productsBasePath}?${params.toString()}`;
  };
  const filteredRow = channelRows.find((row) => row.channel === initialFilters.notReadyOn);

  return (
    <div className="space-y-4">
      {!readOnly && <CarryOnNotice />}
      <PageTabs tabs={tabs} current={current} label={PRODUCT_CONSOLE_COPY.list.tabs} />
      {onDrafts && batchLine && <BatchLine orgId={initialFilters.orgId ?? ""} line={batchLine} />}
      {!onDrafts && <ChannelPills rows={channelRows} current={initialFilters.notReadyOn} hrefFor={channelHref} />}
      <ProductsFilters filters={initialFilters} categories={categories} onFilterChange={updateFilters} />
      {filteredRow && channelsHref && (
        <ChannelFilterNote
          row={filteredRow}
          channelsHref={channelsHref}
          fixHref={(fact) => `${productsBasePath}/fix?channel=${filteredRow.channel}&fact=${fact}`}
        />
      )}
      <ProductsTable
        onSetArchived={handleSetArchived}
        products={data.products}
        pagination={data.pagination}
        onPageChange={(page) => updateFilters({ page })}
        onPageSizeChange={(limit) => updateFilters({ limit })}
        onDelete={handleDelete}
        readOnly={readOnly}
        isPending={isPending}
        // Bulk price, stock, archive and send are for what is on sale; a draft has none of those to change (R9).
        selection={readOnly || onDrafts ? undefined : { selected, onChange: (next) => { setSelected(next); setAllMatching(false); } }}
        drafts={onDrafts}
        onRemoveDraft={(id) => {
          setRemoving(id);
          removal.show();
        }}
        notReadyChannel={filteredRow ? CHANNEL_LABELS[filteredRow.channel] : undefined}
        empty={
          onDrafts && !initialFilters.search
            ? { title: DRAFTS_LIST_COPY.emptyTitle, description: DRAFTS_LIST_COPY.emptyBody, ...(addHref && { action: { label: PRODUCTS_LIST_EMPTY_COPY.add, href: addHref } }) }
            : current === "on_sale" && !initialFilters.search && addHref && stats.draftProducts === 0
              ? { title: PRODUCTS_LIST_EMPTY_COPY.noneTitle, description: PRODUCTS_LIST_EMPTY_COPY.noneBody, action: { label: PRODUCTS_LIST_EMPTY_COPY.add, href: addHref } }
              : { title: PRODUCTS_LIST_EMPTY_COPY.filteredTitle, description: PRODUCTS_LIST_EMPTY_COPY.filteredBody }
        }
      />
      {onDrafts && <p className="text-caption text-muted-foreground">{DRAFTS_LIST_COPY.footer}</p>}
      <RemoveDraftSheet
        open={removal.open}
        onOpenChange={(open) => {
          removal.setOpen(open);
          if (!open) setRemoving(null);
        }}
        onRemove={() => removing && removal.remove(removing)}
        busy={removal.busy}
        error={removal.error}
        refused={removal.refused}
      />
      {!readOnly && (
        <SelectionBar
          count={allMatching ? total : picked.length}
          noun="selected"
          actions={actions}
          onClear={clearSelection}
          selectAll={
            allMatching
              ? { label: CHANNEL_FILTER.clearSelection, onClick: clearSelection }
              : pageAllPicked && total > picked.length
                ? { label: CHANNEL_FILTER.selectAll(total), onClick: () => setAllMatching(true) }
                : undefined
          }
        />
      )}
      <BulkActionDialog
        action={bulk}
        onClose={() => setBulk(null)}
        products={targets}
        locations={locations ?? []}
        marketplaces={marketplaces}
        matching={matching}
        onDone={clearSelection}
      />
      <LockedSheet feature={FEATURE.CHANNELS} shop={plan.shop} open={planSheet} onOpenChange={setPlanSheet} />
    </div>
  );
}

/** The list's filters as "Select all" sends them: which products, never which page or order. */
function scopeOf(filters: ProductFilters): ProductListScope {
  return {
    search: filters.search || undefined,
    categoryId: filters.categoryId || undefined,
    shelf: filters.shelf,
    lowStock: filters.lowStock || undefined,
    outOfStock: filters.outOfStock || undefined,
    wishlistedOnly: filters.wishlistedOnly || undefined,
    notReadyOn: filters.notReadyOn,
  };
}
