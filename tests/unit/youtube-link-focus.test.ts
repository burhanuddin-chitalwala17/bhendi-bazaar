// The Add sheet's YouTube row opens the folded field and hands it focus, which the sheet would
// otherwise take back for its trigger as it closes.
import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useYouTubeLinkField } from "@/hooks/product/useYouTubeLinkField";

const closeEvent = () => ({ preventDefault: vi.fn() }) as unknown as Event;

describe("useYouTubeLinkField", () => {
  it("opens from the sheet and takes the sheet's close focus, once", () => {
    const { result } = renderHook(() => useYouTubeLinkField());
    const input = document.createElement("input");
    document.body.append(input);
    (result.current.field.inputRef as { current: HTMLInputElement | null }).current = input;

    act(() => result.current.openFromSheet());
    expect(result.current.field.open).toBe(true);

    const first = closeEvent();
    result.current.onSheetCloseAutoFocus(first);
    expect(first.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(input);

    const later = closeEvent();
    result.current.onSheetCloseAutoFocus(later);
    expect(later.preventDefault).not.toHaveBeenCalled();
  });

  it("leaves focus to the sheet when it closed for anything else", () => {
    const { result } = renderHook(() => useYouTubeLinkField());
    const event = closeEvent();
    result.current.onSheetCloseAutoFocus(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(result.current.field.open).toBe(false);
  });
});
