"use client";

import { useEffect, useState } from "react";
import type { CatalogueDetailsDTO } from "@server/channels/whatsapp-catalogue/catalogue-view.types";
import { channelsApiClient } from "./channelsApiClient";

/** The details view's rows, read each time it opens (R10). */
export function useCatalogueDetails(orgId: string, open: boolean) {
  const [details, setDetails] = useState<CatalogueDetailsDTO | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const abort = new AbortController();
    setFailed(false);
    channelsApiClient
      .whatsappCatalogue(orgId, abort.signal)
      .then(({ details: next }) => setDetails(next))
      .catch(() => {
        if (!abort.signal.aborted) setFailed(true);
      });
    return () => abort.abort();
  }, [orgId, open]);

  return { details, failed };
}
