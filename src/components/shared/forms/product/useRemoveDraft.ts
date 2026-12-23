"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api-error";
import type { ProductsApiClient } from "@/components/product/console/productsApiClient";
import { DRAFT_MESSAGE } from "@server/catalog/product-draft.types";
import { REMOVE_DRAFT_COPY } from "./draft-copy";

/**
 * Remove a draft (ux.md S5). Already removed elsewhere is success, a draft put on sale meanwhile is refused in the
 * sheet's own words, and anything else is "Try again" in the sheet. The caller refreshes or navigates on `onRemoved`.
 */
export function useRemoveDraft(api: ProductsApiClient, onRemoved: () => void) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const remove = useCallback(
    async (id: string) => {
      setBusy(true);
      setError(null);
      try {
        await api.removeDraft(id);
        toast.success(REMOVE_DRAFT_COPY.removed);
        setOpen(false);
        onRemoved();
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 409 && failure.message === DRAFT_MESSAGE.CANNOT_REMOVE) setRefused(REMOVE_DRAFT_COPY.putOnSale);
        else setError(REMOVE_DRAFT_COPY.failed);
      } finally {
        setBusy(false);
      }
    },
    [api, onRemoved],
  );

  return {
    open,
    busy,
    error,
    refused,
    show: () => {
      setError(null);
      setRefused(null);
      setOpen(true);
    },
    setOpen,
    remove,
  };
}
