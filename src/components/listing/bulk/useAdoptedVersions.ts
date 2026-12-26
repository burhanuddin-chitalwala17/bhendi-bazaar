"use client";

import { useCallback, useRef } from "react";
import { SALE_STATUS, type ProductOutcomeDTO, type SaleOutcomeDTO } from "@server/listing/bulk/batch.types";

/**
 * The version of each product a write just returned (bulk-photo-drop D7). A price or a sale straight after an answer is
 * compared against this and not against the queue's last read, which may not have caught up, so it is not refused as
 * "changed on another device".
 */
export function useAdoptedVersions() {
  const adopted = useRef(new Map<string, number>());
  const adopt = useCallback((outcomes: ReadonlyArray<ProductOutcomeDTO | SaleOutcomeDTO>) => {
    for (const outcome of outcomes) {
      if ((outcome.status === "applied" || outcome.status === SALE_STATUS.ON_SALE) && outcome.version > (adopted.current.get(outcome.productId) ?? 0)) {
        adopted.current.set(outcome.productId, outcome.version);
      }
    }
  }, []);
  const seen = useCallback((productId: string, read: number) => Math.max(adopted.current.get(productId) ?? 0, read), []);
  return { adopt, seen };
}

export type AdoptedVersions = ReturnType<typeof useAdoptedVersions>;
