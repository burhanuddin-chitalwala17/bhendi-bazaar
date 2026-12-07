"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useMutation } from "@/hooks/core/useMutation";
import { postsApiClient } from "./postsApiClient";
import { POSTS_COPY } from "./social-copy";
import { fromMinute, whenWords } from "./post-view";

export interface ReleaseRequest {
  ids: string[];
  /** An IST minute, or null for now. */
  at: string | null;
  asIs?: boolean;
}

/**
 * Post now or a time for waiting, held, late or failed places (D5, D6, D8, Q22): one call for one row or the
 * SelectionBar's many, then the page reads again. `pendingKey` names the request in flight, so only its button spins.
 */
export function usePostRelease(orgId: string) {
  const router = useRouter();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const { mutate } = useMutation(
    (request: ReleaseRequest) => postsApiClient.release(orgId, { destinationIds: request.ids, at: request.at, asIs: request.asIs ?? false }),
    { showToast: true },
  );

  async function release(request: ReleaseRequest): Promise<boolean> {
    const key = keyOf(request);
    setPendingKey(key);
    try {
      await mutate(request);
      toast.success(request.at ? POSTS_COPY.scheduledFor(whenWords(fromMinute(request.at))) : POSTS_COPY.posted);
      router.refresh();
      return true;
    } catch {
      return false;
    } finally {
      setPendingKey((current) => (current === key ? null : current));
    }
  }

  return { release, pendingKey };
}

export const keyOf = (request: ReleaseRequest) => `${[...request.ids].sort().join(",")}@${request.at ?? "now"}${request.asIs ? ":as-is" : ""}`;
