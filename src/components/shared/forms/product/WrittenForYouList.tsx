"use client";

import { Button } from "@/components/ui/button";
import type { SuggestionField } from "@server/catalog/suggestion-marks.types";
import { WRITTEN_FOR_YOU_COPY } from "./assist-copy";
import { FIELD_LABEL } from "./product-copy";

/** Review's "Written for you, not checked yet" (ux.md W5): the fields still marked, each opening its field. Put on sale counts as checking them. */
export function WrittenForYouList({ fields, onOpen }: { fields: readonly SuggestionField[]; onOpen: (field: SuggestionField) => void }) {
  if (fields.length === 0) return null;
  return (
    <section aria-labelledby="written-for-you-heading" className="space-y-2">
      <h3 id="written-for-you-heading" className="text-label font-medium text-foreground">
        {WRITTEN_FOR_YOU_COPY.heading}
      </h3>
      <ul className="flex flex-wrap gap-2">
        {fields.map((field) => (
          <li key={field}>
            <Button type="button" variant="outline" size="sm" onClick={() => onOpen(field)}>
              {FIELD_LABEL[field]}
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-caption text-muted-foreground">{WRITTEN_FOR_YOU_COPY.note}</p>
    </section>
  );
}
