/**
 * The order receipt and the order events move onto the hub (notification-hub/order-updates unit 1, D1; spec R4,
 * R6, A4). The snapshot was recorded on the pre-hub pipeline and is the proof the move changed no word.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

const PREFIX = "rcpt-hub-";
const RUN = Date.now();
const BUYER = "receipt-buyer@example.invalid";
const CREATED = new Date("2026-11-20T06:30:00.000Z");

type Sent = { to: string; subject: string; html: string; idempotencyKey?: string };

describe.skipIf(!isDisposableDb)("order receipt through the hub (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let emailService: typeof import("@server/notifications/email.service").emailService;
  let onPaymentConfirmed: typeof import("@server/checkout/payment-confirmed").onPaymentConfirmed;
  let resolveJob: typeof import("@server/shared/jobs/jobs.registry").resolveJob;
  let JOBS: typeof import("@server/shared/jobs/jobs.config");
  const orderIds: string[] = [];

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ emailService } = await import("@server/notifications/email.service"));
    ({ onPaymentConfirmed } = await import("@server/checkout/payment-confirmed"));
    ({ resolveJob } = await import("@server/shared/jobs/jobs.registry"));
    await import("@server/notifications/notifications.jobs");
    JOBS = await import("@server/shared/jobs/jobs.config");
  });

  afterAll(async () => {
    if (!orderIds.length) return;
    const ids = await deliveryIds();
    await prisma.$executeRawUnsafe(
      `DELETE FROM ${JOBS.JOBS_SCHEMA}.job WHERE name = $1 AND data->'payload'->>'deliveryId' = ANY($2)`,
      JOBS.JOBS_QUEUE,
      ids,
    );
    await prisma.notificationEvent.deleteMany({ where: { eventKey: { in: await eventKeys() } } });
    const inOrders = { orderId: { in: orderIds } };
    await prisma.orgLedgerEntryLine.deleteMany({ where: { entry: inOrders } });
    await prisma.orgLedgerEntry.deleteMany({ where: inOrders });
    await prisma.shipmentItem.deleteMany({ where: { shipment: inOrders } });
    await prisma.shipment.deleteMany({ where: inOrders });
    await prisma.orderItem.deleteMany({ where: inOrders });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.product.deleteMany({ where: { name: { startsWith: PREFIX } } });
  });

  /** Every hub event about these orders: its key names the order. */
  const eventKeys = async () =>
    (await prisma.notificationEvent.findMany({
      where: { OR: orderIds.map((id) => ({ eventKey: { contains: id } })) },
      select: { eventKey: true },
    })).map((e) => e.eventKey);
  const deliveryIds = async () =>
    (await prisma.delivery.findMany({ where: { eventKey: { in: await eventKeys() } }, select: { id: true } })).map((d) => d.id);

  /** Run every send job queued for these orders as the worker would, twice: a redelivered job emails no one twice. */
  async function drain(): Promise<void> {
    const rows = await prisma.$queryRawUnsafe<{ id: string; data: unknown }[]>(
      `SELECT id::text, data FROM ${JOBS.JOBS_SCHEMA}.job WHERE name = $1 AND data->'payload'->>'deliveryId' = ANY($2)`,
      JOBS.JOBS_QUEUE,
      await deliveryIds(),
    );
    for (const row of [...rows, ...rows]) {
      const { definition, payload } = resolveJob(row.data);
      await definition.handler({ jobId: row.id, payload });
    }
  }

  /** A paid order of two lines from two shops, each its own parcel. */
  async function aPaidOrder(code: string) {
    const { orgId, otherOrgId, categoryId } = await ensureFixtures();
    const product = (org: string, price: number, n: number) =>
      prisma.product.create({
        data: {
          name: `${PREFIX}${RUN}-${n}`, slug: `${PREFIX}${RUN}-${code}-${n}`, description: "fixture", price,
          thumbnail: "https://example.invalid/x.webp", weight: 0.5, categoryId, orgId: org,
        },
        select: { id: true },
      });
    const order = await prisma.order.create({
      data: {
        code, createdAt: CREATED, notes: "Ring before 6 <please>",
        address: {
          fullName: "Asha Buyer", email: BUYER, mobile: "+919812345678", addressLine1: "12 Lane", city: "Pune",
          state: "MH", pincode: "411001", country: "India",
        },
        itemsTotal: 230_000, discount: 10_000, grandTotal: 220_000, paymentStatus: "paid", paymentId: `pay-${code}`, paidAt: CREATED,
      },
      select: { id: true },
    });
    orderIds.push(order.id);
    let n = 0;
    for (const [org, price] of [[orgId, 100_000], [otherOrgId, 65_000]] as const) {
      n += 1;
      const p = await product(org, price, n);
      const item = await prisma.orderItem.create({ data: { orderId: order.id, productId: p.id, quantity: n, unitPrice: price }, select: { id: true } });
      await prisma.shipment.create({
        data: {
          code: `${code}-SH${n}`, orderId: order.id, orgId: org, fromPincode: "400001", fromCity: "Mumbai", fromState: "Maharashtra",
          shippingCost: 0, estimatedDelivery: new Date(`2026-11-2${n + 2}T00:00:00.000Z`), items: { create: { orderItemId: item.id, quantity: n } },
        },
      });
    }
    return { orderId: order.id, orgId, otherOrgId };
  }

  it("A4, R4: the receipt reaches the buyer word for word as before the hub, once", async () => {
    const code = `BB-R${String(RUN).slice(-6)}`;
    const { orderId } = await aPaidOrder(code);
    const sends: Sent[] = [];
    const sendEmail = vi
      .spyOn(emailService as unknown as { sendEmail: (o: Sent) => Promise<string | null> }, "sendEmail")
      .mockImplementation(async (o) => {
        sends.push(o);
        return "provider-1";
      });

    await onPaymentConfirmed(orderId);
    await onPaymentConfirmed(orderId);
    await drain();
    await new Promise((r) => setTimeout(r, 0));
    sendEmail.mockRestore();

    expect(sends).toHaveLength(1);
    const { appUrl } = await import("@server/shared/app-url");
    const { formatDate } = await import("@server/notifications/formatters");
    // Dates are formatted in the machine's zone; the snapshot pins what they say, not where it ran.
    const pinned = JSON.stringify({ to: sends[0].to, subject: sends[0].subject, html: sends[0].html }, null, 2)
      .replaceAll(appUrl(), "<origin>")
      .replaceAll(orderId, "<order>")
      .replaceAll(code, "<code>")
      .replaceAll(`${PREFIX}${RUN}`, "<product>")
      .replaceAll(formatDate(CREATED), "<placed>")
      .replaceAll(formatDate(new Date("2026-11-23T00:00:00.000Z")), "<eta>");
    expect(pinned).toMatchSnapshot();
  });

  it("D1, R2: confirming writes one receipt for the buyer and one confirmed event per shop, each once", async () => {
    const code = `BB-C${String(RUN).slice(-6)}`;
    const { orderId, orgId, otherOrgId } = await aPaidOrder(code);
    const sendEmail = vi
      .spyOn(emailService as unknown as { sendEmail: (o: Sent) => Promise<string | null> }, "sendEmail")
      .mockResolvedValue("provider-2");

    await onPaymentConfirmed(orderId);
    await onPaymentConfirmed(orderId);
    sendEmail.mockRestore();

    const events = await prisma.notificationEvent.findMany({
      where: { eventKey: { contains: orderId } },
      include: { deliveries: true },
      orderBy: { eventKey: "asc" },
    });
    const receipt = events.filter((e) => e.kind === "order-receipt");
    const confirmed = events.filter((e) => e.kind === "order-confirmed");
    expect(receipt).toHaveLength(1);
    expect(receipt[0]).toMatchObject({ audience: "BUYER", facts: { orderId } });
    expect(receipt[0].deliveries.map((d) => [d.recipientId, d.channel, d.timing])).toEqual([[BUYER, "email", "AT_ONCE"]]);
    expect(confirmed.map((e) => e.orgId).sort()).toEqual([orgId, otherOrgId].sort());
    // No channel carries "confirmed" until the WhatsApp plug (unit 2): the receipt is today's only email.
    expect(confirmed.flatMap((e) => e.deliveries)).toEqual([]);
  });

  it("Q10: a paid order whose events a crash lost gets exactly one receipt from the sweep; a second sweep adds none", async () => {
    const { sweepMissingReceipts } = await import("@server/checkout/receipt-sweep");
    const now = new Date();
    const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
    const lost = await aPaidOrder(`BB-S${String(RUN).slice(-6)}`);
    const tooNew = await aPaidOrder(`BB-N${String(RUN).slice(-6)}`);
    const tooOld = await aPaidOrder(`BB-O${String(RUN).slice(-6)}`);
    const cancelled = await aPaidOrder(`BB-X${String(RUN).slice(-6)}`);
    await prisma.order.update({ where: { id: cancelled.orderId }, data: { paidAt: minutesAgo(30), status: "cancelled" } });
    // Paid, but onPaymentConfirmed never wrote its events (the crash).
    await prisma.order.update({ where: { id: lost.orderId }, data: { paidAt: minutesAgo(30) } });
    await prisma.order.update({ where: { id: tooNew.orderId }, data: { paidAt: minutesAgo(2) } });
    await prisma.order.update({ where: { id: tooOld.orderId }, data: { paidAt: minutesAgo(3 * 24 * 60) } });
    const paymentBefore = await prisma.order.findMany({ where: { id: { in: [lost.orderId, tooNew.orderId, tooOld.orderId] } }, select: { id: true, paymentStatus: true, paidAt: true }, orderBy: { id: "asc" } });
    const of = async (orderId: string) =>
      prisma.notificationEvent.findMany({ where: { eventKey: { contains: orderId } }, include: { deliveries: true }, orderBy: { eventKey: "asc" } });

    const first = await sweepMissingReceipts(now);
    expect(first.written).toBeGreaterThanOrEqual(1);
    const events = await of(lost.orderId);
    expect(events.filter((e) => e.kind === "order-receipt").map((e) => [e.eventKey, e.deliveries.length])).toEqual([[`order:${lost.orderId}:receipt`, 1]]);
    expect(events.filter((e) => e.kind === "order-confirmed").map((e) => e.orgId).sort()).toEqual([lost.orgId, lost.otherOrgId].sort());
    expect(await of(tooNew.orderId)).toEqual([]);
    expect(await of(tooOld.orderId)).toEqual([]);
    expect(await of(cancelled.orderId)).toEqual([]);

    const second = await sweepMissingReceipts(now);
    const again = await of(lost.orderId);
    expect(again.map((e) => [e.eventKey, e.deliveries.map((d) => d.id)])).toEqual(events.map((e) => [e.eventKey, e.deliveries.map((d) => d.id)]));
    expect(second.written).toBe(0);
    expect(await prisma.delivery.count({ where: { eventKey: `order:${lost.orderId}:receipt` } })).toBe(1);
    // Payment state is only read.
    expect(await prisma.order.findMany({ where: { id: { in: [lost.orderId, tooNew.orderId, tooOld.orderId] } }, select: { id: true, paymentStatus: true, paidAt: true }, orderBy: { id: "asc" } })).toEqual(paymentBefore);
  });

  it("Q11: the sweep's pages walk paidAt then id, so a tie on paidAt across a page edge loses and repeats no order", async () => {
    const { orderRepository } = await import("@server/checkout/order.repository");
    // A window nothing else in the fixture db sits in: the year 2001.
    const at = (s: number) => new Date(Date.UTC(2001, 0, 1, 0, 0, s));
    const made = [];
    for (const [n, s] of [[1, 5], [2, 5], [3, 5], [4, 1]] as const) {
      const o = await aPaidOrder(`BB-P${n}${String(RUN).slice(-6)}`);
      await prisma.order.update({ where: { id: o.orderId }, data: { paidAt: at(s) } });
      made.push(o.orderId);
    }
    const seen: string[] = [];
    let cursor: { paidAt: Date; id: string } | null = null;
    for (;;) {
      const page = await orderRepository.paidBetween(at(0), at(10), cursor, 2);
      if (page.length === 0) break;
      seen.push(...page.map((r) => r.id));
      cursor = page[page.length - 1];
    }
    expect(seen).toEqual([made[3], ...made.slice(0, 3).sort()]);
  });
});
