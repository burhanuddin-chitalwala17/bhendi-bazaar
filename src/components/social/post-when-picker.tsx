"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { fromMinute, indiaMinute, timeProblem, whenChips, whenWords } from "./post-view";
import { WHEN_COPY } from "./social-copy";

/** undefined: nothing picked yet; null: now; a string: that IST minute (Q5). */
export type WhenValue = string | null | undefined;

interface PostWhenPickerProps {
  value: WhenValue;
  onChange: (value: WhenValue) => void;
  /** Releasing a held post offers a time only beside its own Post now. */
  withNow?: boolean;
  error?: string | null;
  /** The clock the chips are cut from; the composer passes its own so a test can pin it. */
  now?: Date;
  /** Already inside a sheet: the time field opens in place, never a sheet over a sheet (ADR-0040). */
  inline?: boolean;
}

/**
 * When (ux.md "When"): Now · Today 6 pm · Tomorrow 10 am · Pick a time, the picked time in words under them.
 * The sheet's field reads India time, which is the shop's own (Q24).
 */
export function PostWhenPicker({ value, onChange, withNow = true, error, now = new Date(), inline = false }: PostWhenPickerProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  const fieldId = useId();
  const chips = whenChips(now, withNow);
  const onChip = chips.some((c) => c.at === value);

  function openSheet(next: boolean) {
    if (next) {
      setDraft(typeof value === "string" ? value : indiaMinute(new Date(now.getTime() + 60 * 60_000)).slice(0, 14) + "00");
      setDraftError(null);
    }
    setOpen(next);
  }

  function use() {
    const problem = timeProblem(draft, new Date());
    if (problem) {
      setDraftError(problem);
      return;
    }
    onChange(draft);
    setOpen(false);
  }

  const pickButton = (
    <Button
      type="button"
      size="sm"
      variant={typeof value === "string" && !onChip ? "default" : "outline"}
      aria-pressed={typeof value === "string" && !onChip}
      onClick={inline ? () => openSheet(!open) : undefined}
    >
      {WHEN_COPY.pick}
    </Button>
  );
  const timeField = (
    <>
      <div className="space-y-2">
        <Label htmlFor={fieldId}>{WHEN_COPY.timeLabel}</Label>
        <Input
          id={fieldId}
          type="datetime-local"
          value={draft}
          aria-invalid={draftError ? true : undefined}
          aria-describedby={draftError ? `${fieldId}-error` : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            setDraftError(null);
          }}
        />
        {draftError && (
          <p id={`${fieldId}-error`} className="text-small text-destructive">
            {draftError}
          </p>
        )}
      </div>
      <div className="flex justify-end">
        <Button type="button" onClick={use}>
          {WHEN_COPY.use}
        </Button>
      </div>
    </>
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label={WHEN_COPY.label}>
        {chips.map((chip) => (
          <Button
            key={chip.key}
            type="button"
            size="sm"
            variant={value !== undefined && chip.at === value ? "default" : "outline"}
            aria-pressed={value !== undefined && chip.at === value}
            onClick={() => onChange(chip.at)}
          >
            {chip.label}
          </Button>
        ))}
        {inline ? (
          pickButton
        ) : (
          <HandoffSheet
            open={open}
            onOpenChange={openSheet}
            wide={HANDOFF_WIDE.POPOVER}
            title={WHEN_COPY.sheetTitle}
            description={WHEN_COPY.sheetDescription}
            closeLabel={WHEN_COPY.close}
            trigger={pickButton}
          >
            {timeField}
          </HandoffSheet>
        )}
      </div>
      {inline && open && <div className="space-y-2">{timeField}</div>}
      {typeof value === "string" && <p className="text-small text-muted-foreground">{whenWords(fromMinute(value))}</p>}
      {error && <p className="text-small text-destructive">{error}</p>}
    </div>
  );
}
