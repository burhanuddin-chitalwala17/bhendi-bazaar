"use client";

import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Spinner } from "@/components/ui/spinner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { useShopPlan } from "@/components/subscriptions/plan-context";
import { holds } from "@server/subscriptions/feature-access.types";
import { FEATURE } from "@/components/subscriptions/features";
import { ROUTES } from "@server/shared/routes";
import { clockOf, type ActiveClock } from "./active-clock";
import { useActiveSeconds } from "@/components/shared/forms/product/useActiveSeconds";
import { BATCH_STATE, type ListingBatchDTO } from "@server/listing/bulk/batch.types";
import { batchApiClient } from "./batchApiClient";
import { BULK_COPY } from "./bulk-copy";
import { CheckGroups } from "./CheckGroups";
import { CloseBatchSheet } from "./CloseBatchSheet";
import { Queue } from "./Queue";
import type { PickLocation } from "./ValueCard";
import { PickPhotos } from "./PickPhotos";
import { Sorting } from "./Sorting";
import { useBatchUploads } from "./BatchUploadProvider";
import { useBatch } from "./useBatch";
import { useGroupEdits } from "./useGroupEdits";
import { usePickedPhotos } from "./usePickedPhotos";
import { usePausedReason } from "./usePausedReason";
import { FLOW, useSortFlow, type FlowPhase } from "./useSortFlow";

interface ScreenProps {
  orgId: string;
  initial: ListingBatchDTO | null;
  /** The shop's active pickup places, for a stock count on a selection (B6). */
  locations?: readonly PickLocation[];
  /** The row the shop came back from (Back to batch); the queue scrolls to it. */
  scrollTo?: string | null;
}

/**
 * The batch at its stage (bulk-photo-drop Q12): pick, sorting, check the groups, the queue. The queue is every stage from the
 * first draft on, so a batch being made already shows the rows made so far.
 */
export function BatchScreen({ orgId, initial, locations = [], scrollTo = null }: ScreenProps) {
  const uploads = useBatchUploads();
  const { batch, failed, gone, refresh, markClosed } = useBatch(orgId, initial);
  if (!uploads) return null;
  return <Stage orgId={orgId} batch={batch} failed={failed} gone={gone} refresh={refresh} markClosed={markClosed} uploads={uploads} locations={locations} scrollTo={scrollTo} />;
}

type StageProps = {
  orgId: string;
  batch: ListingBatchDTO | null;
  failed: boolean;
  gone: { finished: boolean } | null;
  refresh: (full?: boolean) => Promise<ListingBatchDTO | null>;
  markClosed: () => void;
  uploads: NonNullable<ReturnType<typeof useBatchUploads>>;
  locations: readonly PickLocation[];
  scrollTo: string | null;
};

function Stage({ orgId, batch, failed, gone, refresh, markClosed, uploads, locations, scrollTo }: StageProps) {
  const { features } = useShopPlan();
  const canSort = holds(features, FEATURE.AI_LISTING);
  const picked = usePickedPhotos(batch?.photos.length ?? 0);
  const flow = useSortFlow({ orgId, batch, picked, uploads, canSort, refresh });
  const pausedReason = usePausedReason(orgId, canSort);
  const state = batch?.state ?? BATCH_STATE.UPLOADING;
  const [closing, setClosing] = useState(false);
  const clock = useActiveSeconds();

  // The batch left the shop's hands while the queue was open: finished (every product on sale or removed) or closed elsewhere.
  if (!batch && gone?.finished) {
    return <EmptyState title={BULK_COPY.queue.allDone} description="" action={{ label: BULK_COPY.queue.backToProducts, href: ROUTES.org.products(orgId) }} />;
  }

  return (
    <div className="space-y-4">
      {batch && (
        <div className="flex justify-end">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" shape="icon" aria-label={BULK_COPY.close.menu}><Icon name="more" size="sm" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setClosing(true)}>{BULK_COPY.close.confirm}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      <CloseBatchSheet
        orgId={orgId}
        batch={batch}
        open={closing}
        onOpenChange={setClosing}
        uploading={state === BATCH_STATE.UPLOADING && uploads.local.length > 0}
        takeSeconds={() => clockOf(clock).take()}
        giveSeconds={clock.give}
        onClosed={() => void (async () => { markClosed(); if (batch) await uploads.settle(batch.id); await refresh(true); })()}
      />
      {failed && !batch && <p role="status" className="text-small text-muted-foreground">{BULK_COPY.loadFailed}</p>}
      {(state === BATCH_STATE.UPLOADING) && (
        <PickPhotos orgId={orgId} batch={batch} uploads={uploads} picked={picked} flow={flow} canSort={canSort} pausedReason={pausedReason} onChooseAgain={(lost) => void Promise.all(lost.map((key) => batchApiClient.reportPhoto(orgId, batch!.id, key, { state: "FAILED" }).catch(() => undefined))).then(() => refresh())} />
      )}
      {state === BATCH_STATE.SORTING && batch && <Sorting orgId={orgId} batch={batch} onMoved={refresh} />}
      {state === BATCH_STATE.GROUPED && batch && <Grouped key={batch.id} orgId={orgId} batch={batch} canSort={canSort} refresh={refresh} onEmptyChoose={() => setClosing(true)} />}
      {(state === BATCH_STATE.MAKING || state === BATCH_STATE.QUEUE) && batch && <Made orgId={orgId} batch={batch} locations={locations} refresh={refresh} scrollTo={scrollTo} clock={clockOf(clock)} />}
    </div>
  );
}

function Grouped({ orgId, batch, canSort, refresh, onEmptyChoose }: { orgId: string; batch: ListingBatchDTO; canSort: boolean; refresh: () => Promise<ListingBatchDTO | null>; onEmptyChoose: () => void }) {
  const edits = useGroupEdits(orgId, batch);
  const [make, setMake] = useState<FlowPhase>(FLOW.IDLE);
  const [again, setAgain] = useState(false);
  const refs = useMemo(() => new Map(batch.photos.flatMap((p) => (p.assetId && p.ref ? [[p.assetId, p.ref] as const] : []))), [batch.photos]);

  const onMake = useCallback(async () => {
    setMake(FLOW.BUSY);
    try {
      if ((await edits.flush()) !== "saved") {
        setMake(FLOW.FAILED);
        return;
      }
      await batchApiClient.make(orgId, batch.id);
      await refresh();
      setMake(FLOW.IDLE);
    } catch {
      setMake(FLOW.FAILED);
    }
  }, [batch.id, edits, orgId, refresh]);

  const onSortAgain = useCallback(async () => {
    setAgain(true);
    try {
      await batchApiClient.sort(orgId, batch.id);
      await refresh();
    } catch {
      // The groups stay as they are; sorting by hand is still the way on.
    } finally {
      setAgain(false);
    }
  }, [batch.id, orgId, refresh]);

  return (
    <CheckGroups
      batch={batch}
      edits={edits}
      refs={refs}
      makeState={make}
      canSort={canSort}
      sortAgainBusy={again}
      onMake={() => void onMake()}
      onSortAgain={() => void onSortAgain()}
      onChoosePhotos={onEmptyChoose}
      onReload={() => void refresh().then(() => window.location.reload())}
    />
  );
}

function Made({ orgId, batch, locations, refresh, scrollTo, clock }: { orgId: string; batch: ListingBatchDTO; locations: readonly PickLocation[]; refresh: () => Promise<ListingBatchDTO | null>; scrollTo: string | null; clock: ActiveClock }) {
  const making = batch.state === BATCH_STATE.MAKING;
  // Nothing is made yet: the drafts appear one by one (B4 Loading), so the status shows until the first.
  if (making && batch.rows.every((row) => row.product === null)) {
    return (
      <section className="space-y-3 rounded-card border border-border bg-card p-4" aria-live="polite">
        <p className="flex items-center gap-2 text-title font-semibold text-foreground">
          <Spinner size="md" />
          {BULK_COPY.making.title}
        </p>
        <p className="text-body text-muted-foreground">{BULK_COPY.making.body}</p>
      </section>
    );
  }
  return <Queue orgId={orgId} batch={batch} locations={locations} refresh={refresh} scrollTo={scrollTo} clock={clock} />;
}
