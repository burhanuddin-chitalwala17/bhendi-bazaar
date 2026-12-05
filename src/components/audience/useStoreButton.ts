"use client";

import { useState } from "react";
import { toast } from "sonner";

import { useMutation } from "@/hooks/core/useMutation";
import { GROW_COPY } from "./audience-copy";
import { storeButtonApiClient } from "./audienceApiClient";

/** The Grow card's store-button switch (audience Q40): it follows the server's answer; a failed save keeps the old state. */
export function useStoreButton(orgId: string, initial: boolean) {
  const [on, setOn] = useState(initial);
  const save = useMutation((next: boolean) => storeButtonApiClient.set(orgId, { on: next }), {
    errorMessage: GROW_COPY.storeButtonFailed,
    onSuccess: (result) => {
      setOn(result.on);
      toast.success(result.on ? GROW_COPY.storeButtonShown : GROW_COPY.storeButtonHidden);
    },
  });
  const set = (next: boolean) => void save.mutate(next).catch(() => undefined);
  return { on, set, pending: save.isLoading };
}
