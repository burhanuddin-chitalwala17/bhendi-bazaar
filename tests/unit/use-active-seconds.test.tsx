/** The 30-second rule (listing-drafts D17, hld.md D14): a second counts only with the page visible and an input in the last 30 s (spec A11). */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useActiveSeconds } from "@/components/shared/forms/product/useActiveSeconds";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const typeSomething = () => document.dispatchEvent(new Event("input", { bubbles: true }));

describe("useActiveSeconds (spec A11)", () => {
  it("counts nothing before anything is typed", () => {
    const { result } = renderHook(() => useActiveSeconds());
    act(() => void vi.advanceTimersByTime(60_000));
    expect(result.current.take()).toBe(0);
  });

  it("counts the 30 seconds after an input and then stops (A11)", () => {
    const { result } = renderHook(() => useActiveSeconds());
    act(() => typeSomething());
    act(() => void vi.advanceTimersByTime(60_000));
    expect(result.current.take()).toBe(30);
  });

  it("keeps counting while the person keeps typing (A11)", () => {
    const { result } = renderHook(() => useActiveSeconds());
    for (let i = 0; i < 6; i += 1) {
      act(() => typeSomething());
      act(() => void vi.advanceTimersByTime(20_000));
    }
    expect(result.current.take()).toBe(120);
  });

  it("hands the count over once, then starts again from zero, and can be given back after a failed save (A11)", () => {
    const { result } = renderHook(() => useActiveSeconds());
    act(() => typeSomething());
    act(() => void vi.advanceTimersByTime(10_000));
    const taken = result.current.take();
    expect(taken).toBe(10);
    expect(result.current.take()).toBe(0);
    act(() => result.current.give(taken));
    expect(result.current.take()).toBe(10);
  });

  it("never hands over more than the cap a call allows, keeping the rest (D10)", () => {
    const { result } = renderHook(() => useActiveSeconds());
    for (let i = 0; i < 40; i += 1) {
      act(() => typeSomething());
      act(() => void vi.advanceTimersByTime(29_000));
    }
    expect(result.current.take(900)).toBe(900);
    expect(result.current.take(900)).toBeGreaterThan(0);
  });

  it("does not count a second the page is hidden (A11)", () => {
    const { result } = renderHook(() => useActiveSeconds());
    act(() => typeSomething());
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => void vi.advanceTimersByTime(20_000));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    expect(result.current.take()).toBe(0);
  });
});
