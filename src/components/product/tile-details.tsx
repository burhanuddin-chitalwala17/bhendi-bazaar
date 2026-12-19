"use client";

import { ImproveSplitButton } from "@/components/content/improve-split-button";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { AvailableTool } from "@server/content/enhancement.types";
import type { ProductMediaInput } from "@server/catalog/media";
import type { ShotList } from "@server/catalog/shot-list";
import { ImproveIcon } from "./capture-banner";
import { MEDIA_COPY } from "./media-copy";

/** What a tile's "more" sheet can do to its photo; each is absent where it does not apply. */
export interface TileActions {
  onDescribe: (description: string) => void;
  onRemove: () => void;
  /** A slot's photograph becomes an extra. */
  onMoveToExtra?: () => void;
  /** An extra photograph takes a slot. */
  onAssignSlot?: (slotKey: string) => void;
  /** An extra moves earlier or later among the extras. */
  onMove?: (delta: 1 | -1) => void;
  /** A photograph only, since a video has no still to improve. */
  onImprove?: (preselect?: AvailableTool) => void;
  onImproveAi?: () => void;
}

/**
 * Everything a tile used to show as a row, kept one tap away so the grid stays a grid: the
 * description, the slot move, the order among the extras, Improve and Remove. Nothing here is
 * new behaviour; the manager's handlers are the ones the rows called.
 */
export function TileDetails({
  item,
  label,
  slotLabel,
  shotList,
  actions,
}: {
  item: ProductMediaInput;
  /** "front", "extra photo 2", "video 1": what screen readers and the field labels call it. */
  label: string;
  /** Set when the photograph fills a slot. */
  slotLabel: string | null;
  shotList: ShotList;
  actions: TileActions;
}) {
  const isVideo = item.kind !== "IMAGE";
  const { onDescribe, onRemove, onMoveToExtra, onAssignSlot, onMove, onImprove, onImproveAi } = actions;
  return (
    <div className="space-y-3">
      <Input
        value={item.description ?? ""}
        onChange={(event) => onDescribe(event.target.value)}
        placeholder={slotLabel ? MEDIA_COPY.rows.describePhoto : MEDIA_COPY.rows.describePlaceholder}
        aria-label={MEDIA_COPY.rows.describeLabel(label)}
      />
      {/* Only a photograph fills a slot; a video is always an extra (D4). */}
      {!slotLabel && !isVideo && onAssignSlot && (
        <Select value="" onChange={(event) => event.target.value && onAssignSlot(event.target.value)} aria-label={MEDIA_COPY.rows.moveToSlot(label)}>
          <option value="">{MEDIA_COPY.rows.moveToSlotOption}</option>
          {shotList.map((slot) => (
            <option key={slot.key} value={slot.key}>
              {slot.label}
            </option>
          ))}
        </Select>
      )}
      <div className="flex flex-wrap gap-2">
        {slotLabel && onMoveToExtra && (
          <Button type="button" variant="outline" size="lg" onClick={onMoveToExtra}>
            {MEDIA_COPY.rows.moveToExtra}
          </Button>
        )}
        {!slotLabel && onMove && (
          <>
            {/* moveExtra is a no-op at the ends, so the buttons need not be greyed (A8). */}
            <Button type="button" variant="outline" shape="icon" size="lg" onClick={() => onMove(-1)} aria-label={MEDIA_COPY.rows.moveEarlier(label)}>
              <Icon name="move-up" />
            </Button>
            <Button type="button" variant="outline" shape="icon" size="lg" onClick={() => onMove(1)} aria-label={MEDIA_COPY.rows.moveLater(label)}>
              <Icon name="move-down" />
            </Button>
          </>
        )}
        {!isVideo && onImprove && onImproveAi && <ImproveSplitButton onAi={onImproveAi} onTool={(tool) => onImprove(tool)} />}
        {!isVideo && onImprove && !onImproveAi && (
          <Button type="button" variant="outline" size="lg" onClick={() => onImprove()}>
            <ImproveIcon /> {MEDIA_COPY.rows.improveMore}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={onRemove}
          aria-label={slotLabel ? MEDIA_COPY.rows.removeSlotPhoto(slotLabel) : MEDIA_COPY.rows.removeNamed(label)}
        >
          <Icon name="close" /> {MEDIA_COPY.rows.remove}
        </Button>
      </div>
    </div>
  );
}
