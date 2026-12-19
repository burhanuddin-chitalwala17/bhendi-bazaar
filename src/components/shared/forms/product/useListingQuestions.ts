"use client";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import { assistApiClient } from "@/components/listing/assistApiClient";
import type { ListingQuestion } from "@server/listing/listing-questions.types";

/**
 * What buyers will still ask, for W4: from readiness, never a model, so it works while writing is paused. Read again
 * when the person returns to What it is, when the category changes and after each ask (the order moves). A failed read
 * shows nothing: the section is advice.
 */
export function useListingQuestions(orgId: string, team: boolean, productId: string | null, deps: ReadonlyArray<unknown>) {
  const { data } = useAsyncData((signal) => assistApiClient.questions(orgId, productId as string, team, signal), {
    enabled: !!orgId && !!productId,
    refetchDependencies: [orgId, team, productId, ...deps],
  });
  return { questions: (data?.questions ?? []) as ListingQuestion[], noType: data?.noType ?? false };
}
