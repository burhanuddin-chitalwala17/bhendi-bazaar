/** demand-alerts D4, Q21, Q20: what an alert that is off would cost a month, and which orders an alert led to. */
import { describe, expect, it } from "vitest";
import { WHATSAPP_RATES } from "@server/campaigns/rates";
import { attributeOrders, monthEstimatePaise, type AlertSend, type BuyerOrder } from "@server/notifications/alert-figures";

const RATE = WHATSAPP_RATES.paisePerMessage.MARKETING;
const rupeeUp = (paise: number) => Math.ceil(paise / 100) * 100;
const H = 60 * 60 * 1000;
const t0 = new Date("2026-12-01T10:00:00.000Z");
const at = (hours: number) => new Date(t0.getTime() + hours * H);

const send = (eventKey: string, hours: number, productIds: string[] | null, buyer: Partial<AlertSend> = {}): AlertSend => ({
  eventKey,
  at: at(hours),
  phone: "+919800000001",
  email: "a@example.invalid",
  productIds,
  ...buyer,
});
const order = (id: string, hours: number, productIds: string[], buyer: Partial<BuyerOrder> = {}): BuyerOrder => ({
  id,
  code: `BB-${id}`,
  at: at(hours),
  phone: "+919800000001",
  email: "a@example.invalid",
  productIds,
  ...buyer,
});

describe("monthEstimatePaise (D4)", () => {
  it("is the 30 days' reach, scaled to those opted in, at Meta's marketing rate, rounded up to a whole message and rupee", () => {
    expect(monthEstimatePaise(46, { people: 46, optedIn: 46 })).toBe(rupeeUp(46 * RATE));
    expect(monthEstimatePaise(10, { people: 4, optedIn: 1 })).toBe(rupeeUp(3 * RATE)); // 2.5 messages, never below the charge
    expect(monthEstimatePaise(100, { people: 1, optedIn: 1 }) % 100).toBe(0);
  });

  it("is ₹0 with no one in the rule, and never more than everyone reached", () => {
    expect(monthEstimatePaise(10, { people: 0, optedIn: 0 })).toBe(0);
    expect(monthEstimatePaise(5, { people: 2, optedIn: 3 })).toBe(rupeeUp(5 * RATE));
  });

  it("stays integer paise", () => {
    expect(Number.isInteger(monthEstimatePaise(7, { people: 3, optedIn: 2 }))).toBe(true);
  });
});

describe("attributeOrders (Q20)", () => {
  it("counts an order the same buyer placed for the alert's product within 48 hours after it was sent", () => {
    const got = attributeOrders([send("e1", 0, ["p1"])], [order("o1", 47, ["p1", "p9"])]);
    expect(got.get("e1")?.map((o) => o.id)).toEqual(["o1"]);
  });

  it("does not count an order past 48 hours, before the send, of another product, or by another buyer", () => {
    const sends = [send("e1", 0, ["p1"])];
    const orders = [
      order("late", 48.01, ["p1"]),
      order("before", -1, ["p1"]),
      order("other", 2, ["p2"]),
      order("stranger", 2, ["p1"], { phone: "+919800000002", email: "b@example.invalid" }),
    ];
    expect(attributeOrders(sends, orders).size).toBe(0);
  });

  it("matches the buyer by number or by email", () => {
    const byEmail = attributeOrders([send("e1", 0, ["p1"], { phone: null })], [order("o1", 1, ["p1"], { phone: "+919800000009" })]);
    expect(byEmail.get("e1")).toHaveLength(1);
    const byPhone = attributeOrders([send("e1", 0, ["p1"], { email: null })], [order("o1", 1, ["p1"], { email: null })]);
    expect(byPhone.get("e1")).toHaveLength(1);
    const nothing = attributeOrders([send("e1", 0, ["p1"], { phone: null, email: null })], [order("o1", 1, ["p1"], { phone: null, email: null })]);
    expect(nothing.size).toBe(0);
  });

  it("counts an order once, for the latest alert sent before it", () => {
    const got = attributeOrders([send("drop", 0, ["p1"]), send("restock", 5, ["p1"]), send("after", 30, ["p1"])], [order("o1", 10, ["p1"])]);
    expect([...got.keys()]).toEqual(["restock"]);
  });

  it("a cart alert is about any of the shop's products", () => {
    expect(attributeOrders([send("cart", 0, null)], [order("o1", 3, ["p7"])]).get("cart")).toHaveLength(1);
  });
});
