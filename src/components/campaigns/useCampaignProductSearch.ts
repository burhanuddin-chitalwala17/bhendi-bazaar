"use client";

import { useCallback, useMemo, useState } from "react";

import { useDebouncedSearch } from "@/hooks/core/useDebouncedSearch";
import type { CampaignProductDTO } from "@server/campaigns/campaign.types";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";
import { campaignsApiClient } from "./campaignsApiClient";

type More = { query: string; products: CampaignProductDTO[]; nextPage: number | null };

/**
 * The Products search (Q24): a debounced first page per term, more on demand. `results` is null while the box is blank
 * or the first page for it has not come, so the list keeps what it showed rather than flashing "no match".
 */
export function useCampaignProductSearch(orgId: string) {
  const [term, setTerm] = useState("");
  const first = useDebouncedSearch(term.trim(), (q, signal) => campaignsApiClient.products(orgId, q, 1, signal), { skipEmpty: true, dependencies: [orgId] });
  const [more, setMore] = useState<More | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  // Pages fetched for an older term are dropped by comparing, not by an effect.
  const extra = more && first.data && more.query === first.query ? more : null;
  const nextPage = extra ? extra.nextPage : (first.data?.nextPage ?? null);

  const loadMore = useCallback(async () => {
    if (!nextPage || loadingMore) return;
    const query = first.query;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await campaignsApiClient.products(orgId, query, nextPage);
      setMore((before) => ({ query, products: [...(before?.query === query ? before.products : []), ...page.products], nextPage: page.nextPage }));
    } catch {
      setMoreError(CAMPAIGNS_UI_COPY.productSearchFailed);
    } finally {
      setLoadingMore(false);
    }
  }, [orgId, first.query, nextPage, loadingMore]);

  const results = useMemo(() => {
    if (term.trim() === "" || !first.data) return null;
    return [...new Map([...first.data.products, ...(extra?.products ?? [])].map((p) => [p.id, p])).values()];
  }, [term, first.data, extra]);

  return {
    term,
    setTerm,
    results,
    searching: first.isSearching || (term.trim() !== "" && term.trim() !== first.query),
    error: first.error ? CAMPAIGNS_UI_COPY.productSearchFailed : null,
    loadMore,
    done: nextPage === null,
    loadingMore,
    moreError,
  };
}

/** Every product the page offered or a pick turned up, by id, so a picked one keeps its name whatever is searched (Q24). */
export function useKnownProducts(offered: CampaignProductDTO[]) {
  const [learned, setLearned] = useState<ReadonlyMap<string, CampaignProductDTO>>(new Map());
  const known = useMemo(() => new Map([...offered.map((p) => [p.id, p] as const), ...learned]), [offered, learned]);
  const learn = useCallback((product: CampaignProductDTO) => setLearned((before) => new Map(before).set(product.id, product)), []);
  return { known, learn };
}
