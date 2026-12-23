import { writingService } from "@server/content/writing.service";
import { DomainError } from "@server/shared/domain-error";
import { MARKS_MESSAGE, type SuggestionMarks } from "@server/catalog/suggestion-marks.types";

const FIELD = "suggestionMarks";

/** Marks arrive from a device, so each id is checked before it is stored or read (ai-listing-assist D15). */
export const suggestionMarksService = {
  /**
   * The marks as given, once each names a settled reply for this product's own subject. A new draft has
   * no subject, so it takes none; an empty map costs no read.
   */
  async checked(orgId: string, productId: string | null, marks: SuggestionMarks | undefined): Promise<SuggestionMarks | undefined> {
    const ids = [...new Set(Object.values(marks ?? {}))];
    if (!marks || ids.length === 0) return marks;
    if (!productId) throw new DomainError(MARKS_MESSAGE.NO_PRODUCT_YET, { status: 400, field: FIELD });
    const settled = await writingService.settledAmong(ids, orgId, productId);
    if (ids.some((id) => !settled.has(id))) throw new DomainError(MARKS_MESSAGE.NOT_YOURS, { status: 400, field: FIELD });
    return marks;
  },
};
