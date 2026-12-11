"use client";

import { useRef, useState } from "react";

/**
 * The folded YouTube field's state: whether it is open, and handing it focus when the Add sheet's
 * YouTube row opened it. The sheet returns focus to its trigger as it closes, after any effect or
 * frame of ours, so the field takes focus in the sheet's own close-focus event instead.
 */
export function useYouTubeLinkField() {
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusOnClose = useRef(false);

  return {
    field: { open, onOpenChange: setOpen, inputRef },
    openFromSheet: () => {
      focusOnClose.current = true;
      setOpen(true);
    },
    onSheetCloseAutoFocus: (event: Event) => {
      if (!focusOnClose.current) return;
      focusOnClose.current = false;
      event.preventDefault();
      inputRef.current?.focus();
    },
  };
}
