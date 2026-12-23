"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import type { Path } from "react-hook-form";
import type { ProductDetails, ProductFormInput } from "@/components/product/console/types";
import type { ProductForm } from "./ProductSections";
import { versionConflictMessage } from "@server/catalog/product-edit";
import { EDIT_CONFLICT, editConflictOf, rebase, seenStockTotal, staleStockMessage, valueAt, type EditConflict } from "./edit-overview";

/** What a draft's autosave needs to hear from a rebase (listing-drafts D17). */
export interface RebaseListener {
  /** What the server now holds, as the form's values, before the shop's own changes are laid back. */
  onLatest?: (latest: ProductFormInput, product: ProductDetails) => void;
  /** The shop's own changes are back over the newest copy. */
  onReapplied?: (fields: readonly string[]) => void;
  /** The fields typed that no save has taken, so a draft that moved on elsewhere keeps them (ux.md S2 Stale). */
  unsaved?: () => string[];
}

type Pending =
  | { kind: "saved" }
  | { kind: "refused"; conflict: EditConflict; message: string; mine: ProductFormInput; changed: string[] };

/**
 * An edit's save outcome against the page's latest product (product-form D8). A refused save
 * refreshes the page's props, resets to the latest and lays the shop's own changes back over
 * it; a saved one resets to what was stored. No read route: the page is the read.
 */
export function useEditRebase(
  form: ProductForm,
  product: ProductDetails | undefined,
  defaultsOf: (product: ProductDetails) => ProductFormInput,
  /** The version the next save claims to have seen; moved here on every reset. */
  versionRef: RefObject<number>,
  /** A draft's autosave listens here, read at call time: it is made after this hook. */
  listen?: RefObject<RebaseListener>,
) {
  const router = useRouter();
  const pending = useRef<Pending | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());
  const first = useRef(true);

  /** True when the refusal was the product moving on; the caller still rethrows. */
  const refused = useCallback(
    (error: unknown, mine: ProductFormInput, changed: string[]) => {
      const conflict = editConflictOf(error);
      if (!conflict) return false;
      pending.current = { kind: "refused", conflict, message: (error as Error).message, mine, changed };
      // Shown at once, so a slow or failed refresh never leaves the refusal silent.
      setNotice((error as Error).message);
      router.refresh();
      return true;
    },
    [router],
  );

  const saved = useCallback(
    (result: unknown) => {
      const version = (result as { version?: unknown } | null)?.version;
      versionRef.current = typeof version === "number" ? version : versionRef.current + 1;
      // Clean at once, so the leave guard lets go before the refreshed product arrives.
      form.reset(form.getValues());
      pending.current = { kind: "saved" };
      setNotice(null);
      setKept(new Set());
      router.refresh();
    },
    [form, router, versionRef],
  );

  // A refresh hands down a new product object; the first render's is the one the form opened with.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!product) return;
    const latest = defaultsOf(product);
    let outcome = pending.current;
    pending.current = null;
    if (!outcome && product.isDraft && product.version > versionRef.current) {
      // A draft read again after a long time away that moved on elsewhere says so, with the shop's unsaved changes put back (ux.md S2 Stale).
      const edit = { lastEditedById: null, lastEditedAt: product.lastEditedAt, teamEditedAt: product.teamEditedAt, lastEditedByName: product.lastEditedBy };
      outcome = { kind: "refused", conflict: EDIT_CONFLICT.VERSION, message: versionConflictMessage(edit, "", new Date(), true), mine: form.getValues(), changed: listen?.current?.unsaved?.() ?? [] };
    }
    if (!outcome) {
      // Refreshed for another reason: follow it only when nothing typed would be lost, and never
      // back to an older version (the leave guard's history.back() can restore a cached page).
      if (!form.formState.isDirty && product.version >= versionRef.current) {
        form.reset(latest);
        versionRef.current = product.version;
        listen?.current?.onLatest?.(latest, product);
      }
      return;
    }
    form.reset(latest);
    versionRef.current = product.version;
    listen?.current?.onLatest?.(latest, product);
    if (outcome.kind === "saved") return;
    const { values, kept: reapplied, applied } = rebase(latest, outcome.mine, outcome.changed, outcome.conflict);
    for (const path of applied) {
      form.setValue(path as Path<ProductFormInput>, valueAt(values, path) as never, { shouldDirty: true });
    }
    setKept(new Set(reapplied));
    listen?.current?.onReapplied?.(reapplied);
    setNotice(
      outcome.conflict === EDIT_CONFLICT.VERSION
        ? outcome.message
        : staleStockMessage(seenStockTotal(outcome.mine.stockLocations), seenStockTotal(latest.stockLocations)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new product from the server moves this
  }, [product]);

  const dismiss = useCallback(() => {
    setNotice(null);
    setKept(new Set());
  }, []);
  /** A conflict met before a remount: the words and the fields the shop's own queued changes cover (listing-drafts ux.md S2 Refused). */
  const adopt = useCallback((message: string, fields: readonly string[]) => {
    setNotice(message);
    setKept(new Set(fields));
  }, []);
  return { notice, kept, refused, saved, dismiss, adopt };
}
