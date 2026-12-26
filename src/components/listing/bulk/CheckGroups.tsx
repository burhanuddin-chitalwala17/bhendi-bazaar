"use client";

import { useState, type DragEvent } from "react";
import { FORM_FACTOR_QUERY, useMediaQuery } from "@/hooks/core/useMediaQuery";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ActionBar } from "@/components/shared/action-bar";
import { ResponsivePicker } from "@/components/shared/overlays/responsive-picker";
import { cn } from "@/lib/utils";
import { ThumbPicture } from "@/components/product/media-thumb";
import type { ListingBatchDTO } from "@server/listing/bulk/batch.types";
import { BULK_COPY } from "./bulk-copy";
import { SORT_KIND, sortFailureOf } from "./bulk-words";
import { FLOW, type FlowPhase } from "./useSortFlow";
import { coloursIn, type EditGroup } from "./group-edits";
import { SAVE, type GroupEdits } from "./useGroupEdits";

/** A group shows this many photos before "+{n}" (B3 Many items). */
export const GROUP_PHOTOS_SHOWN = 4;
const SIZES = "(min-width: 1024px) 10vw, (min-width: 768px) 16vw, 25vw";

interface Props {
  batch: ListingBatchDTO;
  edits: GroupEdits;
  /** assetId to its stored URL. */
  refs: ReadonlyMap<string, string>;
  makeState: FlowPhase;
  canSort: boolean;
  sortAgainBusy: boolean;
  onMake: () => void;
  onSortAgain: () => void;
  onChoosePhotos: () => void;
  onReload: () => void;
}

/** B3 "Check the groups": move, join, split, remove, and make a product of Not sure, all before anything is made (R4, A4). */
export function CheckGroups({ batch, edits, refs, makeState, canSort, sortAgainBusy, onMake, onSortAgain, onChoosePhotos, onReload }: Props) {
  const [moving, setMoving] = useState(false);
  const wide = useMediaQuery(FORM_FACTOR_QUERY.desktop);
  const failure = sortFailureOf(batch.sort.failedReason);
  const empty = edits.groups.length === 0;
  const notSure = edits.groups.find((g) => g.notSure);
  const products = edits.products;
  const canTryAgain = failure?.kind === SORT_KIND.FAILED && batch.sort.attempts < 2 && canSort;

  const moveTo = (target: Parameters<GroupEdits["move"]>[1]) => {
    edits.move(edits.selected, target);
    edits.clear();
    setMoving(false);
  };

  if (empty) {
    return (
      <section className="space-y-3">
        <p className="text-body text-muted-foreground">{BULK_COPY.groups.empty}</p>
        <Button type="button" onClick={onChoosePhotos}>{BULK_COPY.pick.choose}</Button>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-title font-semibold text-foreground">{BULK_COPY.groups.found(edits.groups.filter((g) => !g.notSure).length)}</h2>
        <p className="text-small text-muted-foreground">{BULK_COPY.groups.lead}</p>
      </div>

      {failure?.kind === SORT_KIND.FAILED && (
        <div role="status" className="space-y-2 rounded-card border border-warning/40 bg-warning/10 p-3">
          <p className="text-small text-foreground">{BULK_COPY.groups.failedSort}</p>
          {canTryAgain && <Button type="button" size="sm" variant="outline" pending={sortAgainBusy} onClick={onSortAgain}>{BULK_COPY.groups.tryAgainSort}</Button>}
        </div>
      )}
      {failure?.kind === SORT_KIND.PAUSED && <p role="status" className="rounded-card border border-warning/40 bg-warning/10 p-3 text-small text-foreground">{BULK_COPY.groups.pausedSort(failure.reason)}</p>}
      {failure?.kind === SORT_KIND.OFF && <p role="status" className="rounded-card border border-border bg-muted p-3 text-small text-foreground">{BULK_COPY.pick.paused(BULK_COPY.reasons.off)}</p>}

      {edits.save === SAVE.FAILED && <p role="status" className="text-small text-warning">{BULK_COPY.groups.saveFailed}</p>}
      {edits.save === SAVE.CHANGED && (
        <div role="alert" className="space-y-2 rounded-card border border-destructive/40 p-3">
          <p className="text-small text-destructive">{BULK_COPY.groups.changedElsewhere}</p>
          <Button type="button" size="sm" variant="outline" onClick={onReload}>{BULK_COPY.groups.reload}</Button>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {edits.groups.filter((g) => !g.notSure).map((group, index) => (
          <GroupCard key={group.key} group={group} index={index} refs={refs} edits={edits} />
        ))}
      </div>

      {notSure && (
        <div className="space-y-2 rounded-card border border-warning/40 bg-warning/10 p-3" {...(wide ? { onDragOver: (e: DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE) && e.preventDefault(), onDrop: (e: DragEvent) => { const id = e.dataTransfer.getData(DRAG_TYPE); if (id) { e.preventDefault(); edits.move(edits.selected.includes(id) ? edits.selected : [id], { to: "notSure" }); edits.clear(); } } } : {})}>
          <h3 className="text-label font-semibold text-foreground">{BULK_COPY.groups.notSure(notSure.photoAssetIds.length)}</h3>
          <PhotoRow group={notSure} refs={refs} edits={edits} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => edits.move(edits.selected.length > 0 ? edits.selected : notSure.photoAssetIds, { to: "new" })}>
              {BULK_COPY.groups.makeProduct}
            </Button>
            {edits.selected.length > 0 && (
              <Button type="button" size="sm" onClick={() => setMoving(true)}>{BULK_COPY.groups.moveToGroup}</Button>
            )}
          </div>
        </div>
      )}

      {edits.overLimit && <p role="alert" className="text-small text-destructive">{BULK_COPY.groups.tooMany}</p>}
      {makeState === FLOW.FAILED && <p role="alert" className="text-small text-destructive">{BULK_COPY.groups.makeFailed}</p>}

      {edits.selected.length > 0 && (
        <div className="sticky bottom-28 z-20 flex items-center gap-2 rounded-card bg-foreground py-2 pl-4 pr-2 text-background">
          <span className="flex-1 text-small">{BULK_COPY.groups.selected(edits.selected.length)}</span>
          <ResponsivePicker
            open={moving}
            onOpenChange={setMoving}
            title={BULK_COPY.groups.moveTitle}
            trigger={<Button type="button" size="sm" variant="inverse">{BULK_COPY.groups.moveTo}</Button>}
          >
            <TargetList groups={edits.groups} onPick={moveTo} />
          </ResponsivePicker>
          <Button type="button" size="sm" variant="inverse" onClick={() => edits.removePhoto(edits.selected)}>{BULK_COPY.groups.removePhoto}</Button>
          <Button type="button" size="sm" variant="inverse" onClick={edits.clear}>{BULK_COPY.groups.clear}</Button>
        </div>
      )}

      <ActionBar>
        <Button type="button" size="lg" pending={makeState === FLOW.BUSY} onClick={edits.overLimit ? undefined : onMake}>
          {BULK_COPY.groups.makeDrafts(products)}
        </Button>
      </ActionBar>
    </section>
  );
}

function GroupCard({ group, index, refs, edits }: { group: EditGroup; index: number; refs: ReadonlyMap<string, string>; edits: GroupEdits }) {
  const colours = coloursIn(group);
  const [joining, setJoining] = useState(false);
  const [over, setOver] = useState(false);
  const wide = useMediaQuery(FORM_FACTOR_QUERY.desktop);
  return (
    <article
      className={cn("space-y-2 rounded-card border border-border bg-card p-3", over && "border-primary ring-2 ring-primary/30")}
      {...(wide ? dropOn(group.key, edits, setOver) : {})}
    >
      <header className="space-y-1">
        <h3 className="truncate text-label font-semibold text-foreground">{group.label || BULK_COPY.groups.groupFallback(index + 1)}</h3>
        {group.familyKey && colours.length > 1 && <p className="text-caption text-muted-foreground">{BULK_COPY.groups.family(colours.length)}</p>}
      </header>
      <PhotoRow group={group} refs={refs} edits={edits} />
      <div className="flex flex-wrap gap-1">
        <ResponsivePicker
          open={joining}
          onOpenChange={setJoining}
          title={BULK_COPY.groups.joinTitle}
          trigger={<Button type="button" size="sm" variant="ghost">{BULK_COPY.groups.joinWith}</Button>}
        >
          <JoinList groups={edits.groups} from={group.key} onPick={(into) => { edits.join(into, group.key); setJoining(false); }} />
        </ResponsivePicker>
        {group.photoAssetIds.length > 1 && <Button type="button" size="sm" variant="ghost" onClick={() => edits.split(group.key)}>{BULK_COPY.groups.split}</Button>}
        {group.familyKey && colours.length > 1 && <Button type="button" size="sm" variant="ghost" onClick={() => edits.separate(group.key)}>{BULK_COPY.groups.notSameDesign}</Button>}
        <Button type="button" size="sm" variant="ghost" onClick={() => edits.removeWhole(group.key)}>{BULK_COPY.groups.removeGroup}</Button>
      </div>
    </article>
  );
}

/** The photo being dragged travels as its asset id; a drop on a group moves it there (B3 `lg:`, drag is extra to Move to…). */
const DRAG_TYPE = "application/x-batch-photo";

function dropOn(key: string, edits: GroupEdits, setOver: (over: boolean) => void) {
  return {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => {
      const id = event.dataTransfer.getData(DRAG_TYPE);
      setOver(false);
      if (!id) return;
      event.preventDefault();
      // A photo of the selection brings the whole selection along.
      edits.move(edits.selected.includes(id) ? edits.selected : [id], { to: "group", key });
      edits.clear();
    },
  };
}

function PhotoRow({ group, refs, edits }: { group: EditGroup; refs: ReadonlyMap<string, string>; edits: GroupEdits }) {
  const [open, setOpen] = useState(false);
  const wide = useMediaQuery(FORM_FACTOR_QUERY.desktop);
  const shown = open ? group.photoAssetIds : group.photoAssetIds.slice(0, GROUP_PHOTOS_SHOWN);
  const rest = group.photoAssetIds.length - shown.length;
  return (
    <ul className="grid grid-cols-4 gap-1.5">
      {shown.map((id) => (
        <li
          key={id}
          className="space-y-1"
          {...(wide ? { draggable: true, onDragStart: (event: DragEvent) => { event.dataTransfer.setData(DRAG_TYPE, id); event.dataTransfer.effectAllowed = "move"; } } : {})}
        >
          <div className="relative aspect-square overflow-hidden rounded-field bg-muted">
            {refs.get(id) && <ThumbPicture item={{ kind: "IMAGE", ref: refs.get(id)!, isThumbnail: false, slot: null }} preview={null} poster={null} sizes={SIZES} />}
            <div className="absolute left-0.5 top-0.5">
              <Checkbox hideLabel label={BULK_COPY.groups.selectPhoto} checked={edits.selected.includes(id)} onChange={() => edits.toggle(id)} />
            </div>
          </div>
          {group.colours[id] && <p className="truncate text-caption text-muted-foreground">{group.colours[id]}</p>}
        </li>
      ))}
      {rest > 0 && (
        <li className="flex items-center justify-center">
          <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(true)}>{BULK_COPY.groups.plusMore(rest)}</Button>
        </li>
      )}
    </ul>
  );
}

function TargetList({ groups, onPick }: { groups: EditGroup[]; onPick: (target: { to: "group"; key: string } | { to: "new" } | { to: "notSure" }) => void }) {
  return (
    <ul className="space-y-1">
      {groups.filter((g) => !g.notSure).map((g, i) => (
        <li key={g.key}>
          <Button type="button" variant="ghost" className="h-auto min-h-11 w-full justify-start whitespace-normal" onClick={() => onPick({ to: "group", key: g.key })}>
            {g.label || BULK_COPY.groups.groupFallback(i + 1)}
          </Button>
        </li>
      ))}
      <li><Button type="button" variant="ghost" className="h-auto min-h-11 w-full justify-start whitespace-normal" onClick={() => onPick({ to: "new" })}>{BULK_COPY.groups.newProduct}</Button></li>
      <li><Button type="button" variant="ghost" className="h-auto min-h-11 w-full justify-start whitespace-normal" onClick={() => onPick({ to: "notSure" })}>{BULK_COPY.groups.notSureOption}</Button></li>
    </ul>
  );
}

function JoinList({ groups, from, onPick }: { groups: EditGroup[]; from: string; onPick: (intoKey: string) => void }) {
  return (
    <ul className="space-y-1">
      {groups.filter((g) => !g.notSure && g.key !== from).map((g, i) => (
        <li key={g.key}>
          <Button type="button" variant="ghost" className="h-auto min-h-11 w-full justify-start whitespace-normal" onClick={() => onPick(g.key)}>
            {g.label || BULK_COPY.groups.groupFallback(i + 1)}
          </Button>
        </li>
      ))}
    </ul>
  );
}
