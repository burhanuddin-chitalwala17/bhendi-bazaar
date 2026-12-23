"use client";

import { useCallback, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { OFFLINE_MESSAGE, TIMEOUT_UNSURE_MESSAGE } from "@/lib/api-client";
import { TEAM_REASON_REQUIRED } from "@/lib/validation/schemas/product.schema";
import { DRAFT_MESSAGE } from "@server/catalog/product-draft.types";
import type { ProductsApiClient } from "@/components/product/console/productsApiClient";

/** What stands under the ready line after a tap that did not put the product on sale (C7 Retryable, Refused). */
export const PUT = { IDLE: "idle", FAILED: "failed", STILL_WAITING: "still_waiting", ALREADY: "already", NEEDS_REASON: "needs_reason" } as const;
export type PutState = (typeof PUT)[keyof typeof PUT];

interface Args {
  api: ProductsApiClient;
  productId: string | null;
  team: boolean;
  reason: () => string;
  /** The one version this screen holds; Put on sale claims it and adopts the one it returns. */
  versionRef: { current: number };
  /** The chat read again: the sale's own line, or the question it now needs, arrives with the state (C7 Terminal error, Stale). */
  reread: () => Promise<unknown>;
}

/**
 * Put on sale from the ready line (listing-chat C7). The command is listing-drafts': the server decides whether the minimum is
 * met, and a refusal turns the message back into the question it needs by the chat's next read. The marketplaces ticked on the ready card go with it (sale-preview D2); none ticked is Bhendi-Bazaar.Com only.
 */
export function usePutFromChat({ api, productId, team, reason, versionRef, reread }: Args) {
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<PutState>(PUT.IDLE);
  const running = useRef(false);

  const put = useCallback(async (channels: readonly string[] = []) => {
    if (!productId || running.current) return;
    if (team && reason().trim().length < 3) return setState(PUT.NEEDS_REASON);
    running.current = true;
    setBusy(true);
    setState(PUT.IDLE);
    try {
      const result = await api.putOnSale(productId, { seenVersion: versionRef.current, ...(channels.length > 0 ? { channels } : {}), ...(team ? { reason: reason().trim() } : {}) });
      if (result.status === "onSale") versionRef.current = result.product.version;
      await reread();
    } catch (error) {
      if (error instanceof ApiError && error.message === DRAFT_MESSAGE.ALREADY_ON_SALE) setState(PUT.ALREADY);
      else if (error instanceof ApiError && error.message === TIMEOUT_UNSURE_MESSAGE) setState(PUT.STILL_WAITING);
      else setState(PUT.FAILED);
      // Whatever it was, the product may have moved: the next read is the truth (a changed version asks again with the new one).
      if (!(error instanceof ApiError && error.message === OFFLINE_MESSAGE)) await reread();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [api, productId, team, reason, versionRef, reread]);

  return { put, busy, state, reasonMessage: TEAM_REASON_REQUIRED };
}
export type PutFromChat = ReturnType<typeof usePutFromChat>;
