"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Spinner } from "@/components/ui/spinner";
import { ActionBar } from "@/components/shared/action-bar";
import { ROUTES } from "@server/shared/routes";
import { PHOTO_STATE, type ListingBatchDTO } from "@server/listing/bulk/batch.types";
import { BULK_COPY } from "./bulk-copy";
import { PhotoTile } from "./PhotoTile";
import { TILE, countOf, tilesOf, type LocalPhoto, type PickTile } from "./batch-tiles";
import { megabytes } from "./bulk-words";
import { FLOW, type useSortFlow } from "./useSortFlow";
import type { usePickedPhotos } from "./usePickedPhotos";
import type { BatchUploads } from "./useBatchUpload";

/** The grid shows this many tiles before "+{n} more" (B1 Many items). */
export const TILES_SHOWN = 12;

interface Props {
  orgId: string;
  batch: ListingBatchDTO | null;
  uploads: BatchUploads;
  picked: ReturnType<typeof usePickedPhotos>;
  flow: ReturnType<typeof useSortFlow>;
  canSort: boolean;
  /** The real reason sorting is paused for a shop that holds AI listing (a spend limit), or null. */
  pausedReason?: string | null;
  onChooseAgain: (lost: string[]) => void;
}

/** B1 "Add many products": pick, see, and send. Every state of ux.md's B1 matrix is a branch below. */
export function PickPhotos({ orgId, batch, uploads, picked, flow, canSort, pausedReason = null, onChooseAgain }: Props) {
  const chooser = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [showAll, setShowAll] = useState(false);
  const [dragging, setDragging] = useState(false);

  const pickedLocal: LocalPhoto[] = picked.photos.map((p) => ({ clientKey: p.clientKey, name: p.name, bytes: p.file.size, preview: p.preview, status: TILE.PICKED }));
  const tiles: PickTile[] = tilesOf(batch?.photos ?? [], [...uploads.local, ...pickedLocal]);
  const total = tiles.length;
  const uploaded = countOf(tiles, TILE.UPLOADED);
  const failed = countOf(tiles, TILE.FAILED);
  const started = (batch?.photos.length ?? 0) > 0;
  const bytes = [...uploads.local, ...pickedLocal].reduce((sum, photo) => sum + photo.bytes, 0);

  const here = batch ? uploads.here.includes(batch.id) : true;
  const sending = tiles.some((t) => t.state === TILE.UPLOADING || (t.state === TILE.WAITING && uploads.local.some((l) => l.clientKey === t.clientKey)));
  const elsewhere = Boolean(batch) && !here && started && uploaded < total && !picked.photos.length && !uploads.local.length;
  const lost = uploads.ready && Boolean(batch) && here && !sending
    ? (batch?.photos ?? []).filter((p) => p.state !== PHOTO_STATE.UPLOADED && !uploads.local.some((l) => l.clientKey === p.clientKey)).map((p) => p.clientKey)
    : [];
  const shown = showAll ? tiles : tiles.slice(0, TILES_SHOWN);
  const busy = flow.phase === FLOW.BUSY;

  const choose = (files: FileList | null) => {
    if (files && files.length > 0) void picked.add(Array.from(files));
  };

  return (
    <div
      className="space-y-4"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!elsewhere) choose(event.dataTransfer.files);
      }}
    >
      {!elsewhere && <p className="text-body text-muted-foreground">{BULK_COPY.pick.lead}</p>}

      {flow.batchOpen && <p role="status" className="rounded-card border border-border bg-muted p-3 text-small text-foreground">{BULK_COPY.pick.batchOpen}</p>}
      {canSort && pausedReason && <p role="status" className="rounded-card border border-border bg-muted p-3 text-small text-foreground">{BULK_COPY.pick.paused(pausedReason)}</p>}
      {!canSort && <p className="rounded-card border border-border bg-muted p-3 text-small text-foreground">{BULK_COPY.pick.paused(BULK_COPY.reasons.off)}</p>}

      {!elsewhere && (
        <div className={dragging ? "space-y-2 rounded-card border-2 border-dashed border-primary p-3" : "space-y-2"}>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => chooser.current?.click()}>
              <Icon name="photos" size="sm" />
              {BULK_COPY.pick.choose}
            </Button>
            <Button type="button" variant="outline" onClick={() => camera.current?.click()}>
              <Icon name="camera" size="sm" />
              {BULK_COPY.pick.take}
            </Button>
          </div>
          <input ref={chooser} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { choose(event.target.files); event.target.value = ""; }} />
          <input ref={camera} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(event) => { choose(event.target.files); event.target.value = ""; }} />
        </div>
      )}

      {picked.notice?.picked != null && <p role="status" className="text-small text-foreground">{BULK_COPY.pick.tooMany(picked.notice.picked)}</p>}
      {(picked.notice?.notPhotos ?? []).slice(0, 3).map((name) => (
        <p key={name} role="status" className="text-small text-muted-foreground">{BULK_COPY.pick.notPhoto(name)}</p>
      ))}
      {(picked.notice?.notPhotos.length ?? 0) > 3 && <p role="status" className="text-small text-muted-foreground">{BULK_COPY.pick.notPhotoMore((picked.notice?.notPhotos.length ?? 0) - 3)}</p>}

      {picked.reading > 0 && (
        <p role="status" className="flex items-center gap-2 text-small text-muted-foreground">
          <Spinner />
          {BULK_COPY.pick.reading}
        </p>
      )}

      {total > 0 && (
        <section className="space-y-3" aria-live="polite">
          <div className="space-y-1">
            <p className="text-title font-semibold text-foreground">{BULK_COPY.pick.chosen(total)}</p>
            {bytes > 0 && <p className="text-small text-muted-foreground">{BULK_COPY.pick.data(megabytes(bytes))}</p>}
            <ProgressLine started={started} elsewhere={elsewhere} online={uploads.online} uploaded={uploaded} total={total} failed={failed} minutesLeft={uploads.minutesLeft} />
          </div>
          <ul className="grid grid-cols-3 gap-2 md:grid-cols-4 lg:grid-cols-6">
            {shown.map((tile) => (
              <PhotoTile key={tile.clientKey} tile={tile} onRetry={(key) => void uploads.retry([key])} />
            ))}
          </ul>
          {tiles.length > TILES_SHOWN && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowAll((open) => !open)}>
              {showAll ? BULK_COPY.tile.showLess : BULK_COPY.pick.more(tiles.length - TILES_SHOWN)}
            </Button>
          )}
          {!started && <p className="text-small text-muted-foreground">{BULK_COPY.pick.smaller}</p>}
        </section>
      )}

      {lost.length > 0 && (
        <div role="status" className="space-y-2 rounded-card border border-warning/40 bg-warning/10 p-3">
          <p className="text-small text-foreground">{BULK_COPY.stale.onlyHere(lost.length)}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => { onChooseAgain(lost); chooser.current?.click(); }}>{BULK_COPY.stale.chooseAgain}</Button>
            <Button type="button" size="sm" pending={busy} onClick={() => void flow.carryOn(lost)}>{BULK_COPY.stale.carryOn}</Button>
          </div>
        </div>
      )}

      {flow.phase === FLOW.PARTIAL && flow.partial && (
        <div role="status" className="space-y-2 rounded-card border border-warning/40 bg-warning/10 p-3">
          <p className="text-small text-foreground">{flow.partial.failed === 1 ? BULK_COPY.partial.questionOne(flow.partial.ok) : BULK_COPY.partial.question(flow.partial.failed, flow.partial.ok)}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => void flow.sortThose()}>{BULK_COPY.partial.sortThe(flow.partial.ok)}</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => void flow.retry()}>{BULK_COPY.partial.tryAgain}</Button>
          </div>
        </div>
      )}

      {flow.empty && total === 0 && <p role="status" className="text-small text-destructive">{BULK_COPY.pick.none}</p>}
      {flow.phase === FLOW.FAILED && (
        <p role="alert" className="text-small text-destructive">{flow.problem?.at === "sort" ? BULK_COPY.pick.sortFailed : flow.problem?.at === "code" ? BULK_COPY.pick.noShopCode : BULK_COPY.pick.startFailed}</p>
      )}

      {!elsewhere && (
        <div className="space-y-2">
          <ActionBar>
            <Button type="button" size="lg" pending={busy} onClick={() => void flow.start()}>
              {BULK_COPY.pick.sort}
            </Button>
          </ActionBar>
          <p className="text-caption text-muted-foreground">{BULK_COPY.pick.monthly}</p>
          <Button asChild variant="link" size="sm" className="px-0">
            <Link href={ROUTES.org.bulkProducts(orgId)} prefetch={false}>{BULK_COPY.uploadSheet}</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

function ProgressLine({
  started, elsewhere, online, uploaded, total, failed, minutesLeft,
}: { started: boolean; elsewhere: boolean; online: boolean; uploaded: number; total: number; failed: number; minutesLeft: number | null }) {
  if (!started) return null;
  if (elsewhere) return <p className="text-small text-muted-foreground">{BULK_COPY.progress.elsewhere(Math.min(uploaded + 1, total), total)}</p>;
  if (uploaded >= total) return null;
  if (!online) return <p role="status" className="text-small text-warning">{BULK_COPY.progress.offline(uploaded, total)}</p>;
  return (
    <p className="text-small text-muted-foreground">
      {BULK_COPY.progress.uploading(Math.min(uploaded + failed + 1, total), total)}
      {failed > 0 && ` · ${BULK_COPY.progress.failedCount(failed)}`}
      {minutesLeft !== null && ` · ${BULK_COPY.progress.minutesLeft(minutesLeft)}`}
    </p>
  );
}
