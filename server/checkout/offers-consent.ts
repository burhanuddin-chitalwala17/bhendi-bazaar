import type { CheckoutOptInPayload } from "@server/shared/jobs/checkout-opt-in.job";

/** The checkout box's wording, by version: new words are a new version (audience D1, Q8). */
export const CHECKOUT_CONSENT_VERSION = "checkout-consent.v2";

/** What the order stores of the box. The version is the server's, never the request's. */
export function offersConsentColumns(ticked: boolean | undefined): { offersConsent: boolean; offersConsentVersion: string | null } {
  return ticked === true
    ? { offersConsent: true, offersConsentVersion: CHECKOUT_CONSENT_VERSION }
    : { offersConsent: false, offersConsentVersion: null };
}

/** The opt-in a paid order hands audience, or null when the box was not ticked. */
export function checkoutOptInOf(
  order: { id: string; offersConsent: boolean; offersConsentVersion: string | null; createdAt: Date; address: unknown; shipments: { orgId: string }[] },
  email: string | null,
): CheckoutOptInPayload | null {
  if (!order.offersConsent || !order.offersConsentVersion) return null;
  const shops = [...new Set(order.shipments.map((s) => s.orgId))];
  if (!shops.length) return null;
  const address = order.address && typeof order.address === "object" ? (order.address as Record<string, unknown>) : {};
  const phone = typeof address.mobile === "string" && address.mobile ? address.mobile : null;
  const name = typeof address.fullName === "string" && address.fullName.trim() ? address.fullName.trim() : null;
  return { orderId: order.id, shops, phone, email, name, version: order.offersConsentVersion, tickedAt: order.createdAt.toISOString() };
}
