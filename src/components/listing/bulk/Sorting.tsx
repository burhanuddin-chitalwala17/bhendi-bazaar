"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ROUTES } from "@server/shared/routes";
import type { ListingBatchDTO } from "@server/listing/bulk/batch.types";
import { batchApiClient } from "./batchApiClient";
import { BULK_COPY } from "./bulk-copy";
import { ageWords } from "./bulk-words";
import { useNow } from "./useNow";

/** The sort is waiting for a worker past this long: "Taking longer than usual" and a way out (Q13). */
export const SORT_LONG_MS = 30 * 60_000;
/** The sort is running past this long: "Still sorting — it's busy right now." */
export const SORT_SLOW_MS = 5 * 60_000;

/** B2 "Sorting": one status card at every size, with the way out the shop is never denied (R11, Q13). */
export function Sorting({ orgId, batch, onMoved }: { orgId: string; batch: ListingBatchDTO; onMoved: () => Promise<unknown> }) {
  const now = useNow();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const requested = batch.sort.requestedAt ? new Date(batch.sort.requestedAt).getTime() : now;
  const started = batch.sort.startedAt ? new Date(batch.sort.startedAt).getTime() : null;
  const waitingMs = Math.max(0, now - requested);
  const waiting = started === null;
  const long = waiting && waitingMs >= SORT_LONG_MS;
  const slow = started !== null && now - started >= SORT_SLOW_MS;

  const sortMyself = async () => {
    setPending(true);
    setFailed(false);
    try {
      await batchApiClient.sortMyself(orgId, batch.id);
      await onMoved();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="space-y-4 rounded-card border border-border bg-card p-4" aria-live="polite">
      <p className="flex items-center gap-2 text-title font-semibold text-foreground">
        <Spinner size="md" />
        {BULK_COPY.sorting.title}
      </p>
      <p className="text-body text-muted-foreground">{BULK_COPY.sorting.usually}</p>
      {waiting && waitingMs >= 60_000 && <p className="text-small text-muted-foreground">{BULK_COPY.sorting.waitingToStart(ageWords(waitingMs))}</p>}
      {slow && <p className="text-small text-muted-foreground">{BULK_COPY.sorting.busy}</p>}
      {long && (
        <div className="space-y-2">
          <p className="text-small text-foreground">{BULK_COPY.sorting.longer}</p>
          <Button type="button" variant="outline" pending={pending} onClick={() => void sortMyself()}>
            {failed ? BULK_COPY.sorting.tryAgain : BULK_COPY.sorting.sortMyself}
          </Button>
        </div>
      )}
      {failed && <p role="alert" className="text-small text-destructive">{BULK_COPY.sorting.couldntStart}</p>}
      <Button asChild variant="ghost">
        <Link href={ROUTES.org.products(orgId)} prefetch={false}>{BULK_COPY.sorting.backToProducts}</Link>
      </Button>
    </section>
  );
}
