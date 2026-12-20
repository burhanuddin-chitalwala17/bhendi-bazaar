"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useShopPlan } from "@/components/subscriptions/plan-context";
import { holds } from "@server/subscriptions/feature-access.types";
import { FEATURE } from "@/components/subscriptions/features";
import { ROUTES } from "@server/shared/routes";
import { BATCH_STATE, type ListingBatchDTO } from "@server/listing/bulk/batch.types";
import { batchApiClient } from "./batchApiClient";
import { BULK_COPY } from "./bulk-copy";
import { CheckGroups } from "./CheckGroups";
import { PickPhotos } from "./PickPhotos";
import { Sorting } from "./Sorting";
import { useBatchUploads } from "./BatchUploadProvider";
import { useBatch } from "./useBatch";
import { useGroupEdits } from "./useGroupEdits";
import { usePickedPhotos } from "./usePickedPhotos";
import { useSortFlow } from "./useSortFlow";

/**
 * The batch at its stage (bulk-photo-drop Q12): pick, sorting, check the groups. A batch already making or in the queue shows
 * its drafts' place until the queue screen is built on this route.
 */
export function BatchScreen({ orgId, initial }: { orgId: string; initial: ListingBatchDTO | null }) {
  const uploads = useBatchUploads();
  const { batch, failed, refresh } = useBatch(orgId, initial);
  if (!uploads) return null;
  return <Stage orgId={orgId} batch={batch} failed={failed} refresh={refresh} uploads={uploads} />;
}

type StageProps = { orgId: string; batch: ListingBatchDTO | null; failed: boolean; refresh: () => Promise<ListingBatchDTO | null>; uploads: NonNullable<ReturnType<typeof useBatchUploads>> };

function Stage({ orgId, batch, failed, refresh, uploads }: StageProps) {
  const { features } = useShopPlan();
  const canSort = holds(features, FEATURE.AI_LISTING);
  const picked = usePickedPhotos(batch?.photos.length ?? 0);
  const flow = useSortFlow({ orgId, batch, picked, uploads, canSort, refresh });
  const state = batch?.state ?? BATCH_STATE.UPLOADING;

  return (
    <div className="space-y-4">
      {failed && !batch && <p role="status" className="text-small text-muted-foreground">{BULK_COPY.loadFailed}</p>}
      {(state === BATCH_STATE.UPLOADING) && (
        <PickPhotos orgId={orgId} batch={batch} uploads={uploads} picked={picked} flow={flow} canSort={canSort} onChooseAgain={(lost) => void Promise.all(lost.map((key) => batchApiClient.reportPhoto(orgId, batch!.id, key, { state: "FAILED" }).catch(() => undefined))).then(() => refresh())} />
      )}
      {state === BATCH_STATE.SORTING && batch && <Sorting orgId={orgId} batch={batch} onMoved={refresh} />}
      {state === BATCH_STATE.GROUPED && batch && <Grouped key={batch.id} orgId={orgId} batch={batch} canSort={canSort} refresh={refresh} />}
      {(state === BATCH_STATE.MAKING || state === BATCH_STATE.QUEUE) && batch && <Made orgId={orgId} batch={batch} />}
    </div>
  );
}

function Grouped({ orgId, batch, canSort, refresh }: { orgId: string; batch: ListingBatchDTO; canSort: boolean; refresh: () => Promise<ListingBatchDTO | null> }) {
  const edits = useGroupEdits(orgId, batch);
  const [make, setMake] = useState<"idle" | "busy" | "failed">("idle");
  const [again, setAgain] = useState(false);
  const refs = useMemo(() => new Map(batch.photos.flatMap((p) => (p.assetId && p.ref ? [[p.assetId, p.ref] as const] : []))), [batch.photos]);

  const onMake = useCallback(async () => {
    setMake("busy");
    try {
      if ((await edits.flush()) !== "saved") {
        setMake("failed");
        return;
      }
      await batchApiClient.make(orgId, batch.id);
      await refresh();
      setMake("idle");
    } catch {
      setMake("failed");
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
      onChoosePhotos={() => void (async () => { await batchApiClient.close(orgId, batch.id).catch(() => undefined); await refresh(); })()}
      onReload={() => void refresh().then(() => window.location.reload())}
    />
  );
}

function Made({ orgId, batch }: { orgId: string; batch: ListingBatchDTO }) {
  const making = batch.state === BATCH_STATE.MAKING;
  return (
    <section className="space-y-3 rounded-card border border-border bg-card p-4">
      <p className="flex items-center gap-2 text-title font-semibold text-foreground">
        {making && <Spinner size="md" />}
        {BULK_COPY.making.title}
      </p>
      <p className="text-body text-muted-foreground">{making ? BULK_COPY.making.body : BULK_COPY.making.madeNote}</p>
      <Button asChild>
        <Link href={ROUTES.org.draftProducts(orgId)} prefetch={false}>{BULK_COPY.making.toDrafts}</Link>
      </Button>
    </section>
  );
}
