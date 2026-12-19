import { useEffect, useState } from "react";

import { FIELD_FILTER, type FieldFilter, type FilterChip } from "@server/listing/form-channels";

/**
 * Which filter chip is showing. "Required" is where a shop starts (what the store needs, before
 * anything a channel asks); a chip the shop taps stays until it leaves. The form stays mounted, so
 * a type can arrive after the first render: with nothing tapped the answer is Required when offered.
 */
export function useFieldFilter(chips: readonly FilterChip[]) {
  const [tapped, setTapped] = useState<FieldFilter | null>(null);
  const has = (key: FieldFilter) => chips.some((chip) => chip.key === key);
  // A tapped chip that leaves (a new type asks other things) is forgotten, so it never returns unasked.
  useEffect(() => {
    if (tapped !== null && !has(tapped)) setTapped(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- has() reads chips
  }, [chips, tapped]);
  const wanted = tapped !== null && has(tapped) ? tapped : has(FIELD_FILTER.REQUIRED) ? FIELD_FILTER.REQUIRED : FIELD_FILTER.ALL;
  const active = chips.find((chip) => chip.key === wanted) ?? chips[0];
  return { active, pick: setTapped };
}
