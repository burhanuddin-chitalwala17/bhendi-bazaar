"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useMutation } from "@/hooks/core/useMutation";
import type { StartFirstOfferBody } from "@/lib/validation/schemas/audience-first-offer.schema";
import { FIRST_OFFER_UI_COPY } from "./audience-copy";
import { firstOfferApiClient } from "./audienceApiClient";

/** Send first offer (ux.md journey 7): starts the run; the card's progress line comes with the refresh. */
export function useStartFirstOffer(orgId: string, onDone: () => void) {
  const router = useRouter();
  return useMutation((body: StartFirstOfferBody) => firstOfferApiClient.start(orgId, body), {
    // The sheet says the server's reason (more arrived, already going) beside the button.
    showToast: false,
    onSuccess: () => {
      toast.success(FIRST_OFFER_UI_COPY.started);
      onDone();
      router.refresh();
    },
  });
}
