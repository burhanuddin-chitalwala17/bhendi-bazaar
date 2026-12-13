"use client";

import { useEffect } from "react";
import { toast } from "sonner";

import type { ListingSource } from "@server/channels/channel-connection.types";

import { BULK } from "./bulk-publish-copy";

/** ux.md "Partial": back from a fix page, the ready count that rose since this tab last saw it is said once. */
export function useMovedToReady(orgId: string, source: ListingSource, ready: number) {
  useEffect(() => {
    const key = `bulk-ready:${orgId}:${source}`;
    const seen = window.sessionStorage.getItem(key);
    window.sessionStorage.setItem(key, String(ready));
    if (seen !== null && ready > Number(seen)) toast.success(BULK.movedToReady(ready - Number(seen)));
  }, [orgId, source, ready]);
}
