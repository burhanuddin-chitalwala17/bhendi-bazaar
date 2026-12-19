"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ProductsApiClient } from "@/components/product/console/productsApiClient";
import { ROUTES } from "@server/shared/routes";
import { CREATION_DRAFT_KEY, readKeptProduct, type KeptProduct } from "./carry-on";

export const CARRY_ON = { NONE: "none", FOUND: "found", UNREADABLE: "unreadable" } as const;

const remove = () => {
  try {
    localStorage.removeItem(CREATION_DRAFT_KEY);
  } catch {
    // Nothing stored, nothing to clear.
  }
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
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(CREATION_DRAFT_KEY);
    } catch {
      return;
    }
    const read = readKeptProduct(raw);
    // A copy with nothing in it is not worth a question: clear it and show nothing.
    // Nothing typed, or a copy that cannot be read, is dropped now: the notice says so and never returns (S8).
    if (read.kind === "none" || read.kind === "unreadable") remove();
    setKept(read);
  }, []);

  const discard = useCallback(() => {
    remove();
    setKept({ kind: "none" });
    setFailed(false);
  }, []);

  const carryOn = useCallback(async () => {
    if (kept.kind !== "found" || !orgId) return;
    setBusy(true);
    setFailed(false);
    try {
      const draft = await api.createDraft(kept.body);
      remove();
      router.push(ROUTES.org.editProduct(orgId, draft.id));
    } catch {
      // The device copy stays, so Try again has something to send.
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [api, kept, orgId, router]);

  return { state: kept.kind, photosLost: kept.kind === "found" && kept.photosLost, busy, failed, carryOn, discard };
}
