/** The buyer's order events on the hub (notification-hub/order-updates unit 1, D1, Q4, Q6). */
import { describe, expect, it } from "vitest";
import { emitInput, ORDER_EVENT_KIND, NOTIFICATION_AUDIENCE } from "@server/notifications/notification.types";
import { policyFor } from "@server/notifications/policy";

const toBuyer = { orgId: "org-1", audience: NOTIFICATION_AUDIENCE.BUYER, recipientRef: "b@example.invalid", facts: { orderId: "ord_1" } };

describe("order events (order-updates D1)", () => {
  it("R4, A4: the receipt is one email at once; confirmed has no channel until WhatsApp's plug", () => {
    expect(policyFor(ORDER_EVENT_KIND.RECEIPT)).toEqual([{ channel: "email", timing: "AT_ONCE" }]);
    expect(policyFor(ORDER_EVENT_KIND.CONFIRMED)).toEqual([]);
  });

  it("an order event is for its one buyer, never every member of the shop", () => {
    for (const kind of Object.values(ORDER_EVENT_KIND)) {
      expect(emitInput.safeParse({ ...toBuyer, kind, eventKey: `order:ord_1:${kind}` }).success).toBe(true);
      expect(
        emitInput.safeParse({ ...toBuyer, kind, audience: NOTIFICATION_AUDIENCE.SHOP_MEMBERS, recipientRef: undefined, eventKey: "k" }).success,
      ).toBe(false);
      expect(emitInput.safeParse({ ...toBuyer, kind, audience: NOTIFICATION_AUDIENCE.SHOP_INBOX, eventKey: "k" }).success).toBe(false);
    }
  });

  it("an order event carries ids, never the order's words", () => {
    const parsed = emitInput.safeParse({ ...toBuyer, kind: ORDER_EVENT_KIND.RECEIPT, eventKey: "k", facts: { orderId: "12 Secret Lane, Pune" } });
    expect(parsed.success).toBe(false);
  });
});

describe("the email plug and order events", () => {
  it("R4: only the receipt is ever an email; a confirmed delivery sends nothing", async () => {
    const { CHANNEL_PLUGS } = await import("@server/notifications/plugs");
    const outcome = await CHANNEL_PLUGS.email.deliver({
      id: "d1",
      recipientId: "b@example.invalid",
      event: { kind: ORDER_EVENT_KIND.CONFIRMED, orgId: "org-1", facts: { orderId: "ord_1" } },
    });
    expect(outcome).toEqual({ state: "SKIPPED", reason: "no email for this order event" });
  });
});
