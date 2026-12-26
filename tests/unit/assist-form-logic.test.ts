/** The pure rules of "Write it for me" on the form (ai-listing-assist U6): what a reply does to a field, and what a failed tap reads as. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import { OFFLINE_MESSAGE } from "@/lib/api-client";
import { FOCUS_ATTEMPTS, focusAssistField, planApply } from "@/components/shared/forms/product/assist-fields";
import { failureOf, PANEL, photoGate } from "@/components/shared/forms/product/assist-panel";

const empty = { name: "", description: "", keyFeatures: [] as string[], categoryId: "" };
const reply = (over: Partial<Parameters<typeof planApply>[0]> = {}) => ({
  offers: { name: "Blue Kurta", description: "Soft cotton.", keyFeatures: ["Cotton"], categoryId: "cat-1" },
  applied: ["name", "description", "keyFeatures", "categoryId"] as const,
  onSale: false,
  ...over,
});

describe("what a reply does to the form (spec A3, A5)", () => {
  it("takes what the server wrote on a draft clean, and offers nothing (spec A3)", () => {
    const plan = planApply(reply(), empty, new Set(), false);
    expect(plan.adopt).toEqual(reply().offers);
    expect(plan.offer).toEqual({});
    expect(plan.local).toEqual({});
  });

  it("offers, never replaces, a field the person filled before the ask (spec A3)", () => {
    const plan = planApply(reply({ applied: ["description", "keyFeatures", "categoryId"] }), { ...empty, name: "Emerald Abaya" }, new Set(), false);
    expect(plan.offer).toEqual({ name: "Blue Kurta" });
    expect(plan.adopt).not.toHaveProperty("name");
  });

  it("treats a field touched during the wait as the person's, even if it is still empty (spec A3, Q31)", () => {
    const plan = planApply(reply(), empty, new Set(["description"]), false);
    expect(plan.offer).toEqual({ description: "Soft cotton." });
    expect(plan.adopt).not.toHaveProperty("description");
    // The server wrote it, so the autosave measures against it and the person's own value is still sent.
    expect(plan.held).toHaveProperty("description", "Soft cotton.");
  });

  it("fills only the form on a product on sale: nothing is the server's, so nothing is held (spec A5)", () => {
    const plan = planApply(reply({ applied: [], onSale: true }), empty, new Set(), true);
    expect(plan.local).toEqual(reply().offers);
    expect(plan.adopt).toEqual({});
    expect(plan.held).toEqual({});
  });

  it("offers the reply, and fills nothing, in a draft's form whose product went on sale during the wait (Q30)", () => {
    const plan = planApply(reply({ applied: [], onSale: true }), empty, new Set(), false);
    expect(plan.offer).toEqual(reply().offers);
    expect(plan.local).toEqual({});
    expect(plan.adopt).toEqual({});
  });

  it("takes nothing as the server's when the product is on sale, whatever a reply says it applied (spec A5)", () => {
    const plan = planApply(reply({ onSale: true }), empty, new Set(), true);
    expect(plan.adopt).toEqual({});
    expect(plan.held).toEqual({});
    expect(plan.local).toEqual(reply().offers);
  });

  it("needs no offer for a field that already holds the suggestion", () => {
    const plan = planApply(reply({ applied: [] }), { ...empty, name: "Blue Kurta" }, new Set(), false);
    expect(plan.offer).not.toHaveProperty("name");
  });

  it("a key feature that is only blank counts as empty", () => {
    const plan = planApply(reply({ applied: [], onSale: true }), { ...empty, keyFeatures: ["  "] }, new Set(), true);
    expect(plan.local.keyFeatures).toEqual(["Cotton"]);
  });
});

describe("how a failed tap reads (spec A6, A10, A11)", () => {
  const refusal = (reason: string, message: string) => new ApiError(message, 429, [{ path: "reason", message: reason }]);

  it("shows the server's words for a limit as sent (spec A10)", () => {
    expect(failureOf(refusal("SHOP_DAY", "You've used today's 50. More from midnight."))).toEqual({ kind: PANEL.REFUSED, message: "You've used today's 50. More from midnight." });
    expect(failureOf(refusal("CEILING", "Write it for me is paused until 1 January.")).kind).toBe(PANEL.REFUSED);
  });

  it("says it is not available for the shop's switch and for a locked route (spec A11)", () => {
    expect(failureOf(refusal("FEATURE_OFF", "x")).kind).toBe(PANEL.UNAVAILABLE_NOW);
    expect(failureOf(new ApiError("locked", 403)).kind).toBe(PANEL.UNAVAILABLE_NOW);
  });

  it("an offline failure is the offline line; a timeout or a server error is the retryable one (spec A6)", () => {
    expect(failureOf(new ApiError(OFFLINE_MESSAGE, 0)).kind).toBe(PANEL.OFFLINE);
    expect(failureOf(new ApiError("slow", 0)).kind).toBe(PANEL.FAILED);
    expect(failureOf(new ApiError("boom", 500)).kind).toBe(PANEL.FAILED);
    expect(failureOf(new Error("odd")).kind).toBe(PANEL.FAILED);
  });
});

describe("what a tap does before any call (spec A13)", () => {
  it("explains a missing photo, waits for an upload, and sends a failed set to Photos (spec A13)", () => {
    expect(photoGate({ landed: 0, uploading: 0, failed: 0 })).toBe(PANEL.NO_PHOTO);
    expect(photoGate({ landed: 0, uploading: 0, failed: 2 })).toBe(PANEL.PHOTOS_FAILED);
    expect(photoGate({ landed: 0, uploading: 1, failed: 0 })).toBe(PANEL.WAITING_UPLOAD);
    expect(photoGate({ landed: 2, uploading: 1, failed: 0 })).toBe(PANEL.WAITING_UPLOAD);
    expect(photoGate({ landed: 2, uploading: 0, failed: 1 })).toBeNull();
  });
});

describe("taking the person to a field (U6 nit)", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("waits for a field under a hidden group to show before focusing it, and focuses it once it does", () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<section id="more" hidden><input name="brandId" /></section>';
    const input = document.querySelector<HTMLInputElement>("input")!;
    focusAssistField("brandId");
    vi.advanceTimersByTime(100);
    expect(document.activeElement).not.toBe(input);
    document.getElementById("more")!.hidden = false;
    vi.advanceTimersByTime(100);
    expect(document.activeElement).toBe(input);
    expect(FOCUS_ATTEMPTS).toBeGreaterThan(1);
  });
});
