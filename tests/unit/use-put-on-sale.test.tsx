/** Put on sale is one command however many taps (listing-drafts A8; ux S4). */
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePutOnSale } from "@/components/shared/forms/product/usePutOnSale";
import { FLUSH } from "@/components/shared/forms/product/useDraftAutosave";

describe("usePutOnSale (spec A8)", () => {
  it("two taps in one tick send one command (A8)", async () => {
    let finish: (v: unknown) => void = () => undefined;
    const command = vi.fn(() => new Promise<never>((resolve) => (finish = resolve as never)));
    const { result } = renderHook(() =>
      usePutOnSale({
        flush: async () => FLUSH.DONE, draftId: () => "d-1", missingLocally: () => [], command, online: true,
        goToStep: vi.fn(), showFirstRefusal: vi.fn(), readyToSend: () => true, onConflict: vi.fn(), onGone: vi.fn(), onSold: vi.fn(),
      }),
    );
    await act(async () => {
      void result.current.tap();
      void result.current.tap();
    });
    expect(command).toHaveBeenCalledTimes(1);
    await act(async () => finish({ status: "onSale", product: {} }));
  });
});
