/**
 * voice-input U4's parts alone: the blocked-microphone sheet's steps per browser (V5, D8, A8), and the heard numbers' set-or-each,
 * place and unusual-price rules (V4, D6, Q9). Nothing here touches a microphone or a route.
 */
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HeardNumbers } from "@/components/listing/voice/HeardNumbers";
import { AllowMicrophone } from "@/components/listing/voice/AllowMicrophone";
import { useHeardNumbers, HOLD, type HeardFill } from "@/components/listing/voice/useHeardNumbers";
import { browserOf, BROWSER } from "@/components/listing/voice/voice-recorder";
import { VOICE_COPY } from "@/components/listing/voice/voice-copy";

vi.mock("@/hooks/core/useMediaQuery", async (actual) => ({ ...(await actual<object>()), useIsTabletUp: () => true }));

const CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const FIREFOX = "Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0";

describe("the browser the sheet speaks to (V5)", () => {
  it("tells Chrome, Safari and any other apart; Chrome on iPhone is Chrome's menu, Firefox is neither", () => {
    expect(browserOf(CHROME)).toBe(BROWSER.CHROME);
    expect(browserOf(SAFARI)).toBe(BROWSER.SAFARI);
    expect(browserOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1")).toBe(BROWSER.CHROME);
    expect(browserOf(FIREFOX)).toBe(BROWSER.OTHER);
  });
});

describe("Allow the microphone (A8, V5 matrix)", () => {
  const sheet = (userAgent: string, still = false) => {
    const tryAgain = vi.fn();
    const typeInstead = vi.fn();
    render(<AllowMicrophone open still={still} onTryAgain={tryAgain} onTypeInstead={typeInstead} userAgent={userAgent} />);
    return { tryAgain, typeInstead };
  };

  it("on Chrome: the title, the blocked line, Chrome's steps, then that typing still works (A8)", () => {
    sheet(CHROME);
    expect(screen.getByText(VOICE_COPY.allowTitle)).toBeInTheDocument();
    expect(screen.getByText("Your phone has blocked the microphone for Bhendi-Bazaar.Com.")).toBeInTheDocument();
    expect(screen.getByText("Tap the lock beside the address, then Permissions, then Microphone: Allow.")).toBeInTheDocument();
    expect(screen.getByText("You can still type, or use your keyboard's own microphone.")).toBeInTheDocument();
    expect(screen.queryByText(VOICE_COPY.stepsSafari)).toBeNull();
  });

  it("on Safari: Safari's steps only", () => {
    sheet(SAFARI);
    expect(screen.getByText("Tap aA beside the address, then Website Settings, then Microphone: Allow.")).toBeInTheDocument();
    expect(screen.queryByText(VOICE_COPY.stepsChrome)).toBeNull();
  });

  it("on a browser with no steps of ours: the general line", () => {
    sheet(FIREFOX);
    expect(screen.getByText("Open your browser's settings for this site and allow the microphone.")).toBeInTheDocument();
  });

  it("tried again and still blocked: the first line says so instead of the plain one (V5 Retryable)", () => {
    sheet(CHROME, true);
    expect(screen.getByText("Still blocked. Follow the steps above, then try again.")).toBeInTheDocument();
    expect(screen.queryByText(VOICE_COPY.blocked)).toBeNull();
  });

  it("Try again and Type instead are the two actions", () => {
    const { tryAgain, typeInstead } = sheet(CHROME);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    fireEvent.click(screen.getByRole("button", { name: "Type instead" }));
    expect(tryAgain).toHaveBeenCalledTimes(1);
    expect(typeInstead).toHaveBeenCalledTimes(1);
  });
});

describe("the heard numbers' rules (V4, Q9, D6)", () => {
  const setup = (over: { packOf?: boolean; places?: Array<{ id: string; name: string; index: number }> } = {}) => {
    const fill: HeardFill = { price: vi.fn(), stock: vi.fn(), weightKg: vi.fn(), pack: vi.fn() };
    const view = renderHook(() => useHeardNumbers({ fill, places: over.places ?? [{ id: "l1", name: "Shop", index: 0 }], packOf: over.packOf ?? true }));
    return { fill, view };
  };
  const price = (amount: string, perSet: number | null = null) => ({ kind: "price" as const, amount, unit: null, perSet });

  it("a price said for a set waits for set-or-each: Yes alone fills nothing (Q16, D6)", () => {
    const { fill, view } = setup();
    act(() => view.result.current.take([price("500", 3)]));
    act(() => view.result.current.yes(view.result.current.heard!.rows[0]));
    expect(fill.price).not.toHaveBeenCalled();
    expect(view.result.current.hold).toBe(HOLD.SET);
  });

  it("'the set' fills the price and the pack count; 'each' fills the price alone", () => {
    const a = setup();
    act(() => a.view.result.current.take([price("500", 3)]));
    act(() => a.view.result.current.chooseSet("set"));
    act(() => a.view.result.current.yes(a.view.result.current.heard!.rows[0]));
    expect(a.fill.price).toHaveBeenCalledWith(500);
    expect(a.fill.pack).toHaveBeenCalledWith(3);

    const b = setup();
    act(() => b.view.result.current.take([price("500", 3)]));
    act(() => b.view.result.current.chooseSet("each"));
    act(() => b.view.result.current.yes(b.view.result.current.heard!.rows[0]));
    expect(b.fill.price).toHaveBeenCalledWith(500);
    expect(b.fill.pack).not.toHaveBeenCalled();
  });

  it("a type without 'Pack of' takes the price as each, never a pack count (Q16)", () => {
    const { fill, view } = setup({ packOf: false });
    act(() => view.result.current.take([price("500", 3)]));
    act(() => view.result.current.yes(view.result.current.heard!.rows[0]));
    expect(fill.price).toHaveBeenCalledWith(500);
    expect(fill.pack).not.toHaveBeenCalled();
  });

  it("stock with two places waits for the shop to say where; one place is chosen for it", () => {
    const two = setup({ places: [{ id: "l1", name: "Shop", index: 0 }, { id: "l2", name: "Godown", index: 1 }] });
    act(() => two.view.result.current.take([{ kind: "stock", amount: "12", unit: null, perSet: null }]));
    act(() => two.view.result.current.yes(two.view.result.current.heard!.rows[0]));
    expect(two.fill.stock).not.toHaveBeenCalled();
    expect(two.view.result.current.hold).toBe(HOLD.PLACE);
    act(() => two.view.result.current.choosePlace("l2"));
    act(() => two.view.result.current.yes(two.view.result.current.heard!.rows[0]));
    expect(two.fill.stock).toHaveBeenCalledWith(1, 12);

    const one = setup();
    act(() => one.view.result.current.take([{ kind: "stock", amount: "12", unit: null, perSet: null }]));
    act(() => one.view.result.current.yes(one.view.result.current.heard!.rows[0]));
    expect(one.fill.stock).toHaveBeenCalledWith(0, 12);
  });

  it("an unusual price is typed again to be sure: another figure typed is judged the same way, the same one is 'yes, really' (D7)", () => {
    const { fill, view } = setup();
    act(() => view.result.current.take([price("9")]));
    act(() => view.result.current.yes(view.result.current.heard!.rows[0]));
    expect(fill.price).not.toHaveBeenCalled();
    act(() => view.result.current.typeUnusual("8"));
    act(() => view.result.current.confirmTyped());
    expect(fill.price).not.toHaveBeenCalled();
    act(() => view.result.current.typeUnusual("9"));
    act(() => view.result.current.confirmTyped());
    expect(fill.price).toHaveBeenCalledWith(9);
    expect(view.result.current.heard).toBeNull();
  });

  it("a set price that is unusual keeps its pack count when typed again to be sure (money, review)", () => {
    const { fill, view } = setup();
    act(() => view.result.current.take([price("9", 3)]));
    act(() => view.result.current.chooseSet("set"));
    act(() => view.result.current.yes(view.result.current.heard!.rows[0]));
    act(() => view.result.current.typeUnusual("9"));
    act(() => view.result.current.confirmTyped());
    expect(fill.price).toHaveBeenCalledWith(9);
    expect(fill.pack).toHaveBeenCalledWith(3);
  });

  it("with no active location a stock figure makes no row, so no dead Yes (review)", () => {
    const { view } = setup({ places: [] });
    act(() => view.result.current.take([{ kind: "stock", amount: "12", unit: null, perSet: null }]));
    expect(view.result.current.heard).toBeNull();
  });

  it("a number that is not a price, stock or weight, or no number at all, makes no rows", () => {
    const { view } = setup();
    act(() => view.result.current.take([{ kind: "mrp", amount: "900", unit: null, perSet: null }]));
    expect(view.result.current.heard).toBeNull();
  });
});

describe("the unusual-price sentence names the category (voice-input review)", () => {
  const unusual = (category?: string) => {
    const fill: HeardFill = { price: vi.fn(), stock: vi.fn(), weightKg: vi.fn(), pack: vi.fn() };
    const Harness = () => {
      const state = useHeardNumbers({ fill, places: [{ id: "l1", name: "Shop", index: 0 }], packOf: true });
      return (
        <>
          <button type="button" onClick={() => state.take([{ kind: "price", amount: "9", unit: null, perSet: null }])}>take</button>
          <button type="button" onClick={() => state.heard && state.yes(state.heard.rows[0])}>yes</button>
          <HeardNumbers state={state} category={category} />
        </>
      );
    };
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "take" }));
    fireEvent.click(screen.getByRole("button", { name: "yes" }));
  };

  it("says 'unusual for Kurtas' when the form knows the category", () => {
    unusual("Kurtas");
    expect(screen.getByRole("alert")).toHaveTextContent("unusual for Kurtas");
  });

  it("keeps 'this kind of product' while there is none", () => {
    unusual(undefined);
    expect(screen.getByRole("alert")).toHaveTextContent("unusual for this kind of product");
  });
});
