"use client";

import { useState } from "react";

import type { ListSelection } from "@server/audience/contact-list.types";

/** The ticked rows, or "all matching" the page's chip and search, which the server resolves (D4). */
export function useListSelection(chip: string, q: string | undefined) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const onChange = (next: ReadonlySet<string>) => {
    setAllMatching(false);
    setSelected(next);
  };
  const clear = () => onChange(new Set());
  const selection: ListSelection = allMatching ? { chip, ...(q ? { q } : {}) } : { contactIds: [...selected] };
  return { selected, onChange, clear, allMatching, selectAll: () => setAllMatching(true), selection };
}
