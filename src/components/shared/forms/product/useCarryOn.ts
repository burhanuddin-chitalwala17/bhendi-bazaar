"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ProductsApiClient } from "@/components/product/console/productsApiClient";
import { ROUTES } from "@server/shared/routes";
import { CREATION_DRAFT_KEY, creationDraftKey, readKeptProduct, type KeptProduct } from "./carry-on";
import { ApiError } from "@/lib/api-error";

export const CARRY_ON = { NONE: "none", FOUND: "found", UNREADABLE: "unreadable" } as const;

const remove = (orgId: string | undefined) => {
  try {
    if (orgId) localStorage.removeItem(creationDraftKey(orgId));
    localStorage.removeItem(CREATION_DRAFT_KEY);
  } catch {
    // Nothing stored, nothing to clear.
  }
};

/**
 * This shop's kept copy. A copy under the old device-wide key has no shop on it, so the first shop to open the
 * notice takes it over (moved, not copied) rather than leaving it orphaned.
 */
const readKept = (orgId: string): string | null => {
  const own = localStorage.getItem(creationDraftKey(orgId));
  if (own) return own;
  const legacy = localStorage.getItem(CREATION_DRAFT_KEY);
  if (legacy) {
    localStorage.setItem(creationDraftKey(orgId), legacy);
    localStorage.removeItem(CREATION_DRAFT_KEY);
  }
  return legacy;
};

/** The "Carry on?" notice's state (ux.md S8): found once on this device, made into a draft on Carry on, never offered again. */
export function useCarryOn() {
  const router = useRouter();
  const params = useParams();
  const orgId = typeof params.orgId === "string" ? params.orgId : undefined;
  const api = useMemo(() => new ProductsApiClient(orgId), [orgId]);
  const [kept, setKept] = useState<KeptProduct>({ kind: "none" });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!orgId) return;
    let raw: string | null = null;
    try {
      raw = readKept(orgId);
    } catch {
      return;
    }
    const read = readKeptProduct(raw);
    // A copy with nothing in it is not worth a question: clear it and show nothing.
    // Nothing typed, or a copy that cannot be read, is dropped now: the notice says so and never returns (S8).
    if (read.kind === "none" || read.kind === "unreadable") remove(orgId);
    setKept(read);
  }, [orgId]);

  const discard = useCallback(() => {
    remove(orgId);
    setKept({ kind: "none" });
    setFailed(false);
  }, [orgId]);

  /** `addPhotos` opens the new draft on its photos step, for a copy whose photos never reached the server (S8 Partial). */
  const carryOn = useCallback(async (addPhotos = false) => {
    if (kept.kind !== "found" || !orgId) return;
    setBusy(true);
    setFailed(false);
    try {
      const draft = await api.createDraft(kept.body);
      remove(orgId);
      router.push(addPhotos ? ROUTES.org.editProductAt(orgId, draft.id, "photos") : ROUTES.org.editProduct(orgId, draft.id));
    } catch (error) {
      // A member the server refuses may not add products: the notice does not show for them (S8 Refused). The copy stays.
      if (error instanceof ApiError && error.status === 403) {
        setKept({ kind: "none" });
        return;
      }
      // The device copy stays, so Try again has something to send.
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [api, kept, orgId, router]);

  return { state: kept.kind, photosLost: kept.kind === "found" && kept.photosLost, busy, failed, carryOn, discard };
}
