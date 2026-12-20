import { BATCH_STATE, type BatchLineDTO } from "@server/listing/bulk/batch.types";
import { BULK_COPY } from "./bulk-copy";
import { batchDate } from "./bulk-format";

export const LINE_SURFACE = { DRAFTS: "drafts", HOME: "home" } as const;
export type LineSurface = (typeof LINE_SURFACE)[keyof typeof LINE_SURFACE];

/** B9's one line, in the words of the surface it sits on (ux.md B9 Success). The Drafts tab and Home read the same projection. */
export function batchLineText(line: BatchLineDTO, surface: LineSurface): string {
  const date = batchDate(line.startedAt);
  switch (line.state) {
    case BATCH_STATE.UPLOADING: return BULK_COPY.line.uploading(date);
    case BATCH_STATE.SORTING: return BULK_COPY.line.sorting(date);
    case BATCH_STATE.GROUPED: return line.sortFailed ? BULK_COPY.line.sortFailed : BULK_COPY.line.sorted;
    default:
      if (line.toFinish === null) return BULK_COPY.line.making(date);
      return surface === LINE_SURFACE.HOME ? BULK_COPY.line.home(date, line.toFinish) : BULK_COPY.line.toFinish(date, line.toFinish);
  }
}
