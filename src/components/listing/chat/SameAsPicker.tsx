"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ResponsivePicker } from "@/components/shared/overlays/responsive-picker";
import type { ChatQuestion } from "@server/listing/listing-questions.types";
import { SAME_COPY } from "./chat-copy";
import { COPY_VIEW, confirmLines } from "./chat-copy-plan";
import type { CopyAnswers } from "./useCopyAnswers";

interface Props {
  copy: CopyAnswers;
  questions: readonly ChatQuestion[];
  /** The product's category, in words, for "Your latest {category}". */
  category: string;
}

/**
 * "Same as…" under a type question (listing-chat C6): a sheet on a phone, a popover from `md:`. The latest product in this category
 * first, a search for any other, then what would be copied shown back before **Copy answers** (programme Q20).
 */
export function SameAsPicker({ copy, questions, category }: Props) {
  const confirm = copy.view === COPY_VIEW.CONFIRM && copy.preview ? confirmLines(copy.preview, questions, category) : null;
  return (
    <ResponsivePicker
      open={copy.open}
      onOpenChange={copy.setOpen}
      title={SAME_COPY.title}
      className="w-80"
      trigger={
        <Button type="button" variant="ghost" size="sm" className="min-h-10">
          {SAME_COPY.trigger}
        </Button>
      }
    >
      {confirm ? (
        <div className="space-y-3">
          {confirm.lines.map((line) => (
            <p key={line} className="text-body text-foreground">{line}</p>
          ))}
          {copy.failed && <p role="alert" className="text-small text-destructive">{SAME_COPY.failed}</p>}
          <div className="flex flex-wrap gap-2">
            {confirm.canCopy && (
              <Button type="button" className="min-h-10" pending={copy.busy} onClick={() => void copy.copy()}>
                {copy.failed ? SAME_COPY.tryAgain : SAME_COPY.copy}
              </Button>
            )}
            <Button type="button" variant="outline" className="min-h-10" onClick={copy.back}>{SAME_COPY.close}</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <Input className="min-h-10" type="search" aria-label={SAME_COPY.searchLabel} placeholder={SAME_COPY.search} value={copy.query} onChange={(e) => copy.setQuery(e.target.value)} />
          {copy.loading && <Skeleton role="status" aria-busy="true" className="h-10 w-full" />}
          {copy.listFailed && <p role="alert" className="text-small text-destructive">{SAME_COPY.failed}</p>}
          {copy.failed && <p role="alert" className="text-small text-destructive">{SAME_COPY.failed}</p>}
          <ul className="space-y-1">
            {!copy.searching && copy.latest && (
              <li>
                <Button type="button" variant="secondary" className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left" pending={copy.busy && copy.target?.id === copy.latest.id} onClick={() => void copy.pick(copy.latest!)}>
                  {SAME_COPY.latest(category, copy.latest.name)}
                </Button>
              </li>
            )}
            {copy.rest.map((option) => (
              <li key={option.id}>
                <Button type="button" variant="ghost" className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left" pending={copy.busy && copy.target?.id === option.id} onClick={() => void copy.pick(option)}>
                  {option.name.trim() || SAME_COPY.untitled}
                </Button>
              </li>
            ))}
          </ul>
          {!copy.loading && !copy.listFailed && !copy.latest && !copy.searching && <p className="text-small text-muted-foreground">{SAME_COPY.none(category)}</p>}
        </div>
      )}
    </ResponsivePicker>
  );
}
