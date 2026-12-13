/**
 * The media library re-reads itself while a video on its first page is processing, so a finished
 * video shows without a reload — and stops asking once nothing is, or nobody is looking.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const { useRefreshWhile, REFRESH_WHILE_INTERVAL_MS, REFRESH_WHILE_MAX_TICKS } = await import("@/hooks/core/useRefreshWhile");

let visibility: DocumentVisibilityState = "visible";
beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useRefreshWhile", () => {
  it("re-reads the page on each tick while active, and stops when it is not", () => {
    const { rerender } = renderHook(({ active }) => useRefreshWhile(active), { initialProps: { active: true } });
    vi.advanceTimersByTime(REFRESH_WHILE_INTERVAL_MS * 2);
    expect(refresh).toHaveBeenCalledTimes(2);

    rerender({ active: false });
    vi.advanceTimersByTime(REFRESH_WHILE_INTERVAL_MS * 3);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("waits while the tab is hidden", () => {
    visibility = "hidden";
    renderHook(() => useRefreshWhile(true));
    vi.advanceTimersByTime(REFRESH_WHILE_INTERVAL_MS * 3);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("gives up after its last tick, so a stuck video does not re-read the page forever", () => {
    renderHook(() => useRefreshWhile(true));
    vi.advanceTimersByTime(REFRESH_WHILE_INTERVAL_MS * (REFRESH_WHILE_MAX_TICKS + 10));
    expect(refresh).toHaveBeenCalledTimes(REFRESH_WHILE_MAX_TICKS);
  });
});
