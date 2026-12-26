"use client";

import { useEffect, useState } from "react";
import { useIsDesktopUp } from "@/hooks/core/useMediaQuery";
import { LIVE_SETTLE_MS, useSellPlaces } from "@/components/channel/useSellPlaces";
import { useTickedChannels } from "@/components/channel/useTickedChannels";
import { useReadyCard } from "./useReadyCard";
import type { ProductFormInput } from "@/components/product/console/types";
import { missingNow } from "./draft-payload";
import { ROUTES } from "@server/shared/routes";
import type { ProductMediaInput } from "@server/catalog/media";

interface ReviewSaleArgs {
  form: { getValues: () => ProductFormInput };
  orgId: string;
  team: boolean;
  drafting: { autosave: { id: () => string | null; savedAt: unknown; flush: () => Promise<unknown> }; stockTouched: () => boolean };
  /** The form is on Review: the card and the places are only read there. */
  onReview: boolean;
}

/**
 * The ready card, preview and "Where it will sell" of a draft, composed from their one-job hooks (sale-preview U5). Nothing
 * here validates: the card stands where the sale minimum holds (the server's own rule, run on the form as it is), and a
 * place that cannot be read just says so.
 */
export function useReviewSale({ form, orgId, team, drafting, onReview }: ReviewSaleArgs) {
  const productId = drafting.autosave.id();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [backToPreview, setBackToPreview] = useState(false);
  const missing = productId ? missingNow(form.getValues(), drafting.stockTouched()) : null;
  // From `lg:` the preview stands beside the form on every step, refreshed as the draft saves (sale-preview Q1).
  const live = useIsDesktopUp();
  const wanted = onReview || previewOpen || live;
  const state = useSellPlaces({ orgId, productId, team, enabled: wanted && missing !== null && missing.length === 0, version: drafting.autosave.savedAt, settleMs: live ? LIVE_SETTLE_MS : 0 });
  const ticks = useTickedChannels(state.places);
  const card = useReadyCard({ missing, onSale: false, places: state.places });

  // "Preview" on the chat's ready card opens the form on Review with the preview already up (R6).
  useEffect(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("preview") === "1") setPreviewOpen(true);
  }, []);

  // The form re-renders on every change (it watches its fields), so reading the values here is current.
  const media: ProductMediaInput[] = form.getValues().media ?? [];
  const stock = (form.getValues().stockLocations ?? []).reduce((n, row) => n + (Number(row.quantity) || 0), 0);
  const chatHref = team && productId ? ROUTES.admin.productChat(productId) : productId ? ROUTES.org.productChat(orgId, productId) : ROUTES.org.newProduct(orgId);
  return {
    orgId, team, productId, chatHref, stock, photo: media.find((m) => m.kind === "IMAGE")?.ref ?? null,
    flush: () => drafting.autosave.flush(),
    state,
    ticks,
    card,
    live,
    previewOpen,
    backToPreview,
    openPreview: () => void drafting.autosave.flush().finally(() => (setBackToPreview(false), setPreviewOpen(true))),
    closePreview: () => setPreviewOpen(false),
    /** Edit: the preview closes and a way back stays on the form (A7). */
    edit: () => (setPreviewOpen(false), setBackToPreview(true)),
    reopen: () => (setBackToPreview(false), setPreviewOpen(true)),
  };
}
export type ReviewSale = ReturnType<typeof useReviewSale>;
