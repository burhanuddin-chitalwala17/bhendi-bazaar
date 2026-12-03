/**
 * notification-hub/demand-alerts unit 1 against a real schema: each trigger is emitted by the domain where the fact
 * changes, and its fan-out writes one hub event per opted-in contact its audience rule reaches, once (D1, D2).
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("demand alerts: triggers and audience rules (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let messages: typeof import("@server/notifications/marketing-messages").marketingMessages;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let stock: typeof import("@server/catalog/stock.repository").stockRepository;
  let products: typeof import("@server/catalog/product.repository").adminProductsRepository;
  let carts: typeof import("@server/cart/cart.repository").cartRepository;
  let alerts: typeof import("@server/notifications/demand-alerts.service").demandAlertsService;
  let rules: typeof import("@server/notifications/audience-rules");
  let resolveJob: typeof import("@server/shared/jobs/jobs.registry").resolveJob;
  let JOBS: typeof import("@server/shared/jobs/jobs.config");
  let N: typeof import("@server/notifications/notification.types");
  let A: typeof import("@server/audience/consent.types");

  let hub: typeof import("@server/notifications/notifications.service").notificationsService;
  let settings: typeof import("@server/campaigns/messaging-settings.service").messagingSettingsService;
  let savedSettings: { alerts: unknown; hours: unknown } | null;
  const day = { open: "00:00", close: "24:00" };
  const ALWAYS_OPEN = { MON: day, TUE: day, WED: day, THU: day, FRI: day, SAT: day, SUN: day };

  const stamp = `da${Date.now().toString(36)}`;
  let shop: string;
  let actor: string;
  let categoryId: string;
  let addressId: string;
  let n = 0;
  const restores: Array<() => void> = [];
  const made = { users: [] as string[], products: [] as string[], events: [] as string[] };

  const words = async () => ({ whatsApp: { template: { name: "t", language: "en" as never }, values: {} }, email: { subject: "s", html: "<p>h</p>" } });

  /** A signed-in buyer: an account, and (when `opted`) the shop's contact for them opted in on WhatsApp. */
  const buyer = async (opted: boolean) => {
    n += 1;
    const email = `${stamp}-${n}@example.invalid`;
    const user = await prisma.user.create({ data: { email, name: `Buyer ${n}` }, select: { id: true } });
    made.users.push(user.id);
    const contact = await prisma.contact.create({ data: { orgId: shop, email, source: A.CONTACT_SOURCE.ORDER }, select: { id: true } });
    if (opted) {
      await audience.recordOptIn({ sender: shop, contactId: contact.id, channel: A.CONSENT_CHANNEL.WHATSAPP, source: A.CONSENT_SOURCE.CHECKOUT_BOX, evidence: { orderId: `${stamp}-${n}` } });
    }
    return { userId: user.id, contactId: contact.id };
  };

  const product = async (pricePaise: number, units: number) => {
    n += 1;
    const p = await prisma.product.create({
      data: { slug: `${stamp}-p${n}`, name: `Alert product ${n}`, description: "", price: pricePaise, orgId: shop, categoryId, thumbnail: "" },
      select: { id: true },
    });
    made.products.push(p.id);
    if (units > 0) await prisma.productStock.create({ data: { productId: p.id, orgAddressId: addressId, quantity: units } });
    return p.id;
  };

  const wish = async (userId: string, productId: string) => {
    await prisma.wishlist.upsert({ where: { userId }, create: { userId, items: { create: { productId } } }, update: { items: { create: { productId } } } });
  };

  /** Run each queued job of `type` whose payload names `needle`, twice as a redelivery would, then remove it. */
  async function run(type: string, needle: string): Promise<number> {
    const rows = await prisma.$queryRawUnsafe<{ id: string; data: unknown }[]>(
      `SELECT id::text, data FROM ${JOBS.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' = $2 AND (data->'payload')::text LIKE $3`,
      JOBS.JOBS_QUEUE,
      type,
      `%${needle}%`,
    );
    for (const row of [...rows, ...rows]) {
      const { definition, payload } = resolveJob(row.data);
      await definition.handler({ jobId: row.id, payload });
    }
    await prisma.$executeRawUnsafe(`DELETE FROM ${JOBS.JOBS_SCHEMA}.job WHERE id::text = ANY($1)`, rows.map((r) => r.id));
    return rows.length;
  }

  /** Every fan-out page queued for this org, run until none is left. */
  async function fanOuts(): Promise<void> {
    while ((await run("alerts.fan-out", shop)) > 0);
  }

  const eventsFor = (contactId: string, kind: string) =>
    prisma.notificationEvent.findMany({ where: { orgId: shop, kind, deliveries: { some: { recipientId: contactId } } }, select: { facts: true, eventKey: true } });

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ marketingMessages: messages } = await import("@server/notifications/marketing-messages"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ stockRepository: stock } = await import("@server/catalog/stock.repository"));
    ({ adminProductsRepository: products } = await import("@server/catalog/product.repository"));
    ({ cartRepository: carts } = await import("@server/cart/cart.repository"));
    ({ demandAlertsService: alerts } = await import("@server/notifications/demand-alerts.service"));
    rules = await import("@server/notifications/audience-rules");
    ({ resolveJob } = await import("@server/shared/jobs/jobs.registry"));
    await import("@server/notifications/notifications.jobs");
    JOBS = await import("@server/shared/jobs/jobs.config");
    N = await import("@server/notifications/notification.types");
    A = await import("@server/audience/consent.types");
    ({ orgId: shop, userId: actor, categoryId, orgAddressId: addressId } = await ensureFixtures());
    hub = (await import("@server/notifications/notifications.service")).notificationsService;
    ({ messagingSettingsService: settings } = await import("@server/campaigns/messaging-settings.service"));
    savedSettings = await prisma.messagingSettings.findUnique({ where: { orgId: shop }, select: { alerts: true, hours: true } });
    for (const alert of ["priceDrop", "backInStock", "cartLeft", "auctions"] as const) await settings.setAlert(shop, actor, alert, true);
    await prisma.messagingSettings.update({ where: { orgId: shop }, data: { hours: ALWAYS_OPEN } });
  });

  beforeEach(() => {
    for (const kind of Object.values(N.MARKETING_KIND)) restores.push(messages.use(kind, words));
  });

  afterAll(async () => {
    restores.reverse().forEach((r) => r());
    if (savedSettings) await prisma.messagingSettings.update({ where: { orgId: shop }, data: { alerts: savedSettings.alerts as object, hours: savedSettings.hours as object } });
    else await prisma.messagingSettings.deleteMany({ where: { orgId: shop } });
    await prisma.alertGuard.deleteMany({ where: { productId: { in: made.products } } });
    const contactIds = (await prisma.contact.findMany({ where: { orgId: shop, email: { startsWith: stamp } }, select: { id: true } })).map((c) => c.id);
    await prisma.notificationEvent.deleteMany({ where: { orgId: shop, deliveries: { some: { recipientId: { in: contactIds } } } } });
    await prisma.$executeRawUnsafe(`DELETE FROM ${JOBS.JOBS_SCHEMA}.job WHERE data->>'type' LIKE 'alerts.%' AND (data->'payload')::text LIKE $1`, `%${shop}%`);
    await prisma.bid.deleteMany({ where: { eventId: { in: made.events } } });
    await prisma.biddingEvent.deleteMany({ where: { id: { in: made.events } } });
    await prisma.contact.deleteMany({ where: { orgId: shop, email: { startsWith: stamp } } });
    await prisma.cart.deleteMany({ where: { userId: { in: made.users } } });
    await prisma.wishlist.deleteMany({ where: { userId: { in: made.users } } });
    await prisma.productStock.deleteMany({ where: { productId: { in: made.products } } });
    await prisma.product.deleteMany({ where: { id: { in: made.products } } });
    await prisma.user.deleteMany({ where: { id: { in: made.users } } });
  });

  it("a list price cut from ₹1,499 to ₹1,199 alerts its opted-in wishlisters once (spec A1)", async () => {
    const p = await product(149_900, 5);
    const yes = await buyer(true);
    const no = await buyer(false);
    await wish(yes.userId, p);
    await wish(no.userId, p);

    await prisma.$transaction((tx) => products.bulkSetPriceIn(tx, { orgId: shop, excludeArchived: true }, [p], { mode: "set", pricePaise: 119_900 }, { userId: actor, team: false }, new Date()));
    expect(await run("alerts.price-cut", p)).toBe(1);
    await fanOuts();

    const got = await eventsFor(yes.contactId, N.MARKETING_KIND.PRICE_DROPPED);
    expect(got).toHaveLength(1);
    expect(got[0].facts).toEqual({ productId: p, fromPaise: "149900", toPaise: "119900" });
    expect(await eventsFor(no.contactId, N.MARKETING_KIND.PRICE_DROPPED)).toHaveLength(0);
  });

  it("a price raised is no drop, and nothing is queued (spec A1)", async () => {
    const p = await product(100_000, 5);
    await prisma.$transaction((tx) => products.bulkSetPriceIn(tx, { orgId: shop, excludeArchived: true }, [p], { mode: "set", pricePaise: 120_000 }, { userId: actor, team: false }, new Date()));
    expect(await run("alerts.price-cut", p)).toBe(0);
  });

  it("stock back from none alerts the wishlisters, once per restock; a second unit is no restock (spec A2)", async () => {
    const p = await product(50_000, 0);
    const yes = await buyer(true);
    await wish(yes.userId, p);

    await prisma.$transaction((tx) => stock.adjust(p, [{ orgAddressId: addressId, quantity: 3 }], tx));
    expect(await run("alerts.restocked", p)).toBe(1);
    await fanOuts();
    expect(await eventsFor(yes.contactId, N.MARKETING_KIND.BACK_IN_STOCK)).toHaveLength(1);

    await prisma.$transaction((tx) => stock.adjust(p, [{ orgAddressId: addressId, quantity: 4, seenQuantity: 3 }], tx));
    expect(await run("alerts.restocked", p)).toBe(0);
  });

  it("askedBackInStock answers who asked in a chat for that product (spec A2, D2)", async () => {
    const p = await product(50_000, 0);
    await audience.recordBackInStockRequest({ orgId: shop, productId: p, platform: "whatsapp", personKey: `${stamp}-wa`, evidence: { messageId: `${stamp}-m`, at: new Date() } });
    const asked = await rules.askersPage(shop, p, null);
    expect(asked.map((a) => a.personKey)).toEqual([`${stamp}-wa`]);
    await prisma.backInStockRequest.deleteMany({ where: { productId: p } });
  });

  it("a cart left an hour gets one alert; a change in that hour (ordering clears it) cancels the first (spec A3)", async () => {
    const p = await product(20_000, 5);
    const owner = await buyer(true);

    await carts.upsert(owner.userId, [{ productId: p, quantity: 1 }] as never);
    const first = await prisma.cart.findUniqueOrThrow({ where: { userId: owner.userId }, select: { id: true, version: true } });
    await carts.clear(owner.userId);
    expect(await alerts.cartLeft(first.id, first.version)).toBe(0);

    await carts.upsert(owner.userId, [{ productId: p, quantity: 2 }] as never);
    await run("alerts.cart-left", first.id);
    await fanOuts();
    expect(await eventsFor(owner.contactId, N.MARKETING_KIND.CART_LEFT)).toHaveLength(1);
  });

  it("an outbid bidder hears at once; an ending-soon for a moved close tells nobody (spec A4)", async () => {
    const p = await product(300_000, 1);
    const first = await buyer(true);
    const second = await buyer(true);
    const now = Date.now();
    const event = await prisma.biddingEvent.create({
      data: {
        slug: `${stamp}-b`, productId: p, orgId: shop, startAt: new Date(now - 60_000), endAt: new Date(now + 3_600_000),
        startingBidPaise: 400_000, maxIncreasePaise: 100_000, quickBidsPaise: [10_000], referencePricePaise: 300_000, createdById: actor,
        highestBidPaise: 450_000, bidCount: 2,
      },
      select: { id: true, endAt: true },
    });
    made.events.push(event.id);
    const was = await prisma.bid.create({ data: { eventId: event.id, amountPaise: 400_000, userId: first.userId }, select: { id: true } });
    const lead = await prisma.bid.create({ data: { eventId: event.id, amountPaise: 450_000, userId: second.userId }, select: { id: true } });

    expect(await alerts.outbid(event.id, lead.id, was.id)).toBe(1);
    await fanOuts();
    expect(await eventsFor(first.contactId, N.MARKETING_KIND.AUCTION_OUTBID)).toHaveLength(1);
    expect(await eventsFor(second.contactId, N.MARKETING_KIND.AUCTION_OUTBID)).toHaveLength(0);

    expect(await alerts.endingSoon(event.id, new Date(event.endAt.getTime() + 60_000).toISOString())).toBe(0);
    expect(await alerts.endingSoon(event.id, event.endAt.toISOString())).toBe(1);
    await fanOuts();
    expect(await eventsFor(first.contactId, N.MARKETING_KIND.AUCTION_ENDING_SOON)).toHaveLength(1);
    expect(await eventsFor(second.contactId, N.MARKETING_KIND.AUCTION_ENDING_SOON)).toHaveLength(1);
  });

  it("an alert the shop has not turned on fans out to nobody (spec R1, D4)", async () => {
    const p = await product(50_000, 0);
    const yes = await buyer(true);
    await wish(yes.userId, p);
    await prisma.productStock.create({ data: { productId: p, orgAddressId: addressId, quantity: 1 } });
    await settings.setAlert(shop, actor, "backInStock", false);
    try {
      expect(await alerts.restocked(`${stamp}-silent`, [p])).toBe(0);
    } finally {
      await settings.setAlert(shop, actor, "backInStock", true);
    }
    expect((await settings.get(shop)).alerts).toEqual({ priceDrop: true, backInStock: true, cartLeft: true, auctions: true });
  });

  it("a price that rose back before the send is skipped and recorded (spec A5)", async () => {
    const p = await product(200_000, 5);
    const yes = await buyer(true);
    await wish(yes.userId, p);
    restores.reverse().forEach((r) => r());
    restores.length = 0;
    await alerts.priceCut(`${stamp}-a5`, [{ productId: p, fromPaise: 250_000, toPaise: 200_000 }]);
    await fanOuts();
    await prisma.product.update({ where: { id: p }, data: { price: 260_000 } });
    const delivery = await prisma.delivery.findFirstOrThrow({ where: { recipientId: yes.contactId, event: { kind: N.MARKETING_KIND.PRICE_DROPPED } }, select: { id: true } });
    await hub.deliver(delivery.id);
    expect(await prisma.delivery.findUniqueOrThrow({ where: { id: delivery.id }, select: { state: true, reason: true } })).toEqual({
      state: N.DELIVERY_STATE.SKIPPED,
      reason: N.MARKETING_SKIP.PRICE_ROSE_BACK,
    });
  });

  it("a second price drop on the same product the same day does not alert the buyer again (Q8)", async () => {
    const p = await product(300_000, 5);
    const yes = await buyer(true);
    await wish(yes.userId, p);
    await alerts.priceCut(`${stamp}-g1`, [{ productId: p, fromPaise: 350_000, toPaise: 300_000 }]);
    await fanOuts();
    await prisma.product.update({ where: { id: p }, data: { price: 280_000 } });
    await alerts.priceCut(`${stamp}-g2`, [{ productId: p, fromPaise: 300_000, toPaise: 280_000 }]);
    await fanOuts();
    expect(await eventsFor(yes.contactId, N.MARKETING_KIND.PRICE_DROPPED)).toHaveLength(1);
  });

  it("outside shop hours an alert waits for the opening, and ending-soon is dropped (spec A4, Q7)", async () => {
    await prisma.messagingSettings.update({ where: { orgId: shop }, data: { hours: { ...ALWAYS_OPEN, THU: { open: "09:00", close: "21:00" } } } });
    try {
      const elevenPm = new Date("2026-12-03T17:30:00Z"); // Thursday 11 pm IST
      const page = { orgId: shop, ref: `${stamp}-hours`, facts: { cartId: `${stamp}-c` }, triggerKey: `${stamp}-h`, afterId: null };
      expect(await alerts.fanOutPage({ ...page, kind: N.MARKETING_KIND.AUCTION_ENDING_SOON, rule: rules.AUDIENCE_RULE.BIDDERS }, elevenPm)).toBe(0);
      expect(await alerts.fanOutPage({ ...page, kind: N.MARKETING_KIND.CART_LEFT, rule: rules.AUDIENCE_RULE.CART_OWNER }, elevenPm)).toBe(0);
      const waiting = await prisma.$queryRawUnsafe<{ type: string; start_after: Date }[]>(
        `SELECT data->'payload'->>'kind' AS type, start_after FROM ${JOBS.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' = 'alerts.fan-out' AND (data->'payload')::text LIKE $2`,
        JOBS.JOBS_QUEUE,
        `%${stamp}-hours%`,
      );
      expect(waiting.map((w) => w.type)).toEqual([N.MARKETING_KIND.CART_LEFT]);
      expect(waiting[0].start_after.toISOString()).toBe("2026-12-04T00:00:00.000Z"); // Friday 00:00 IST, always open
    } finally {
      await prisma.$executeRawUnsafe(`DELETE FROM ${JOBS.JOBS_SCHEMA}.job WHERE (data->'payload')::text LIKE $1`, `%${stamp}-hours%`);
      await prisma.messagingSettings.update({ where: { orgId: shop }, data: { hours: ALWAYS_OPEN } });
    }
  });

  it("the shop's rows show each switch and its last 30 days (spec R1)", async () => {
    const rows = await alerts.rows(shop);
    expect(rows.map((r) => [r.alert, r.on])).toEqual([["priceDrop", true], ["backInStock", true], ["cartLeft", true], ["auctions", true]]);
  });
});
