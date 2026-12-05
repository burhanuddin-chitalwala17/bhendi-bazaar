"use client";

import { useEffect, useState } from "react";
import { CATALOGUE_LINE, type WhatsAppCatalogueDTO } from "@server/channels/whatsapp-catalogue/catalogue-view.types";
import { channelsApiClient } from "./channelsApiClient";

/** How often the first send's progress is asked after, and when asking stops (ux.md "First use"). */
export const CATALOGUE_POLL_MS = 5_000;
export const CATALOGUE_POLL_LIMIT_MS = 15 * 60_000;

/**
 * The catalogue line, followed while the first send is adding products so "40 of 142" moves; a hidden
 * tab does not ask, a failed ask is skipped.
 */
export function useCatalogueLine(orgId: string, initial: WhatsAppCatalogueDTO) {
  const [line, setLine] = useState(initial);
  useEffect(() => setLine(initial), [initial]);
  const adding = line.line === CATALOGUE_LINE.FIRST_USE;

  useEffect(() => {
    if (!adding) return;
    const startedAt = Date.now();
    const abort = new AbortController();
    const timer = setInterval(async () => {
      if (Date.now() - startedAt >= CATALOGUE_POLL_LIMIT_MS) return clearInterval(timer);
      if (document.visibilityState === "hidden") return;
      try {
        const { line: next } = await channelsApiClient.whatsappCatalogueLine(orgId, abort.signal);
        if (next) setLine(next);
      } catch {
        // The next tick asks again.
      }
    }, CATALOGUE_POLL_MS);
    return () => {
      clearInterval(timer);
      abort.abort();
    };
  }, [orgId, adding]);

  return { line, setLine };
}
