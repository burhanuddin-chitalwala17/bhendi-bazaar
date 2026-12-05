"use client";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import { orderCardApiClient } from "./replyApiClient";

/** A cart's order card, read on open and again after a link goes (inbox-whatsapp D4): computed by the server, never cached. */
export function useOrderCard(orgId: string, messageId: string) {
  return useAsyncData(async (signal) => (await orderCardApiClient.card(orgId, messageId, signal)).card, { refetchDependencies: [orgId, messageId] });
}
