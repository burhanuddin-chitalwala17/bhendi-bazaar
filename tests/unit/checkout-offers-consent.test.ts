import { describe, expect, it } from "vitest";
import { checkoutOptInOf, CHECKOUT_CONSENT_VERSION, offersConsentColumns } from "@server/checkout/offers-consent";
import { createOrderWithShipmentsSchema } from "@/lib/validation/schemas/order.schemas";
import { CHECKOUT_COPY } from "@/components/checkout/checkout-copy";

describe("the checkout box (audience D1, Q8)", () => {
  it("stores the server's wording version only when ticked; unticked or absent stores nothing (spec A1)", () => {
    expect(offersConsentColumns(true)).toEqual({ offersConsent: true, offersConsentVersion: CHECKOUT_CONSENT_VERSION });
    expect(offersConsentColumns(false)).toEqual({ offersConsent: false, offersConsentVersion: null });
    expect(offersConsentColumns(undefined)).toEqual({ offersConsent: false, offersConsentVersion: null });
  });

  it("the request carries a tick, never a version", () => {
    const shape = createOrderWithShipmentsSchema.shape;
    expect(shape.offersConsent.safeParse(true).success).toBe(true);
    expect(shape.offersConsent.safeParse("yes").success).toBe(false);
    expect("offersConsentVersion" in shape).toBe(false);
  });

  it("a paid order hands on each shop once, its phone, email and name, or nothing when unticked", () => {
    const order = {
      id: "o1", offersConsent: true, offersConsentVersion: CHECKOUT_CONSENT_VERSION, createdAt: new Date("2026-12-03T00:00:00Z"),
      address: { mobile: "+919820012345", fullName: " Asha " }, shipments: [{ orgId: "a" }, { orgId: "b" }, { orgId: "a" }],
    };
    expect(checkoutOptInOf(order, "a@example.invalid")).toEqual({
      orderId: "o1", shops: ["a", "b"], phone: "+919820012345", email: "a@example.invalid", name: "Asha",
      version: CHECKOUT_CONSENT_VERSION, tickedAt: "2026-12-03T00:00:00.000Z",
    });
    expect(checkoutOptInOf({ ...order, offersConsent: false }, null)).toBeNull();
  });

  it("names every shop and Bhendi Bazaar, word for word from ux.md", () => {
    expect(CHECKOUT_COPY.offersConsent(["Niqab Boutique"])).toBe(
      "I agree to get offers from Niqab Boutique and, separately, from Bhendi Bazaar, on WhatsApp and email. I can stop either any time.",
    );
    expect(CHECKOUT_COPY.offersConsent(["A", "B", "C"])).toContain("from A, B and C and, separately");
  });
});
