/**
 * social-selling/audience unit 2 against a real schema: a ticked checkout box becomes consent for every shop in the
 * order and the platform, on WhatsApp and email, once the payment is confirmed (D1, Q8; spec A1). The job is run as the
 * worker would, from its queue row.
 */
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { isDisposableDb } from "../helpers/test-db";

const RUN = Date.now();
const EMAIL = `opt-${RUN}@example.invalid`;

describe.skipIf(!isDisposableDb)("checkout box opt-in (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let audience: typeof import("@server/audience/audience.service").audienceService;
  let onPaymentConfirmed: typeof import("@server/checkout/payment-confirmed").onPaymentConfirmed;
  let resolveJob: typeof import("@server/shared/jobs/jobs.registry").resolveJob;
  let JOBS: typeof import("@server/shared/jobs/jobs.config");
  const orgs: string[] = [];
  const orderIds: string[] = [];
  let n = 0;

  const phone = () => `+9198${String(RUN).slice(-6)}${String(++n).padStart(2, "0")}`;

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ audienceService: audience } = await import("@server/audience/audience.service"));
    ({ onPaymentConfirmed } = await import("@server/checkout/payment-confirmed"));
    ({ resolveJob } = await import("@server/shared/jobs/jobs.registry"));
    JOBS = await import("@server/shared/jobs/jobs.config");
    await import("@server/audience/audience.jobs");
    for (const tag of ["A", "B"]) {
      const org = await prisma.org.create({ data: { code: `OPT${tag}-${RUN}`, handle: `opt${tag.toLowerCase()}${RUN}`, name: `Shop ${tag}`, email: `opt${tag}-${RUN}@example.invalid` }, select: { id: true } });
      orgs.push(org.id);
    }
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DELETE FROM ${JOBS.JOBS_SCHEMA}.job WHERE name = $1 AND data->'payload'->>'orderId' = ANY($2)`, JOBS.JOBS_QUEUE, orderIds);
    await prisma.notificationEvent.deleteMany({ where: { OR: orderIds.map((id) => ({ eventKey: { contains: id } })) } });
    await prisma.orgLedgerEntryLine.deleteMany({ where: { entry: { orderId: { in: orderIds } } } });
    await prisma.orgLedgerEntry.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.shipment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.contact.deleteMany({ where: { orgId: { in: orgs } } });
    await prisma.org.deleteMany({ where: { id: { in: orgs } } });
  });

  /** A paid order with one parcel from each shop. */
  async function aPaidOrder(mobile: string, ticked: boolean) {
    const order = await prisma.order.create({
      data: {
        code: `BB-O${String(RUN).slice(-5)}${++n}`,
        address: { fullName: "Asha Buyer", email: EMAIL, mobile, addressLine1: "12 Lane", city: "Pune", state: "MH", pincode: "411001", country: "India" },
        grandTotal: 100_000, paymentStatus: "paid", paymentId: `pay-opt-${RUN}-${n}`, paidAt: new Date(),
        offersConsent: ticked, offersConsentVersion: ticked ? "checkout-consent.v2" : null,
      },
      select: { id: true },
    });
    orderIds.push(order.id);
    for (const [i, orgId] of orgs.entries()) {
      await prisma.shipment.create({
        data: { code: `OPT-${RUN}-${n}-${i}`, orderId: order.id, orgId, fromPincode: "400001", fromCity: "Mumbai", fromState: "Maharashtra", shippingCost: 0, estimatedDelivery: new Date() },
      });
    }
    return order.id;
  }

  const queued = (orderId: string) =>
    prisma.$queryRawUnsafe<{ id: string; data: unknown }[]>(
      `SELECT id::text, data FROM ${JOBS.JOBS_SCHEMA}.job WHERE name = $1 AND data->>'type' = 'audience.checkout-opt-in' AND data->'payload'->>'orderId' = $2`,
      JOBS.JOBS_QUEUE,
      orderId,
    );

  async function runQueued(orderId: string) {
    for (const row of await queued(orderId)) {
      const { definition, payload } = resolveJob(row.data);
      await definition.handler({ jobId: row.id, payload });
    }
  }

  const contactAt = (orgId: string, phoneE164: string) => prisma.contact.findUnique({ where: { orgId_phoneE164: { orgId, phoneE164 } } });

  it("a ticked box opts the buyer in to every shop in the order and the platform, on WhatsApp and email, once paid (spec A1, Q8)", async () => {
    const mobile = phone();
    const orderId = await aPaidOrder(mobile, true);
    expect(await queued(orderId)).toHaveLength(0);

    await onPaymentConfirmed(orderId);
    expect(await queued(orderId)).toHaveLength(1);
    await runQueued(orderId);

    for (const orgId of orgs) {
      const contact = await contactAt(orgId, mobile);
      expect(contact).toMatchObject({ source: "ORDER", email: EMAIL, name: "Asha Buyer" });
      for (const sender of [orgId, "PLATFORM"]) {
        for (const channel of ["WHATSAPP", "EMAIL"] as const) {
          expect(await audience.may(sender, contact!.id, channel)).toEqual({ yes: true });
        }
      }
      const history = await audience.history(orgId, contact!.id);
      expect(history).toHaveLength(2);
      expect(history[0]).toMatchObject({ change: "OPT_IN", source: "CHECKOUT_BOX", evidence: { orderId, version: "checkout-consent.v2" } });
    }
  });

  it("Q38: a hand-over lost at payment is queued by the sweep once; one handed at payment, too old or unticked is not", async () => {
    const { sweepLostOptIns, handOnOptIn } = await import("@server/checkout/opt-in-handover");
    const { orderRepository } = await import("@server/checkout/order.repository");
    const now = new Date();
    const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);
    const lost = await aPaidOrder(phone(), true);
    const handed = await aPaidOrder(phone(), true);
    await onPaymentConfirmed(handed);
    const old = await aPaidOrder(phone(), true);
    const unticked = await aPaidOrder(phone(), false);
    await prisma.order.updateMany({ where: { id: { in: [lost, handed, unticked] } }, data: { paidAt: minutesAgo(30) } });
    await prisma.order.update({ where: { id: old }, data: { paidAt: minutesAgo(3 * 24 * 60) } });

    await sweepLostOptIns(now);
    expect(await queued(lost)).toHaveLength(1);
    expect(await queued(handed)).toHaveLength(1);
    expect(await queued(old)).toHaveLength(0);
    expect(await queued(unticked)).toHaveLength(0);

    await sweepLostOptIns(now);
    // A confirmation replayed after the sweep handed it queues nothing either.
    expect(await handOnOptIn((await orderRepository.findById(lost))!)).toBe(false);
    expect(await queued(lost)).toHaveLength(1);
    await runQueued(lost);
    const contact = await prisma.contact.findFirst({ where: { orgId: orgs[0], consentEvents: { some: { source: "CHECKOUT_BOX", evidence: { path: ["orderId"], equals: lost } } } } });
    expect(contact).not.toBeNull();
  });

  it("Q38: a failed enqueue leaves the order unmarked, so the sweep still hands it on", async () => {
    const jobs = await import("@server/shared/jobs/jobs.client");
    const { handOnOptIn } = await import("@server/checkout/opt-in-handover");
    const { orderRepository } = await import("@server/checkout/order.repository");
    const orderId = await aPaidOrder(phone(), true);
    const spy = vi.spyOn(jobs, "jobsClient").mockRejectedValueOnce(new Error("queue down"));
    try {
      await expect(handOnOptIn((await orderRepository.findById(orderId))!)).rejects.toThrow("queue down");
    } finally {
      spy.mockRestore();
    }
    expect(await prisma.order.findUnique({ where: { id: orderId }, select: { offersConsentHandedAt: true } })).toEqual({ offersConsentHandedAt: null });
    expect(await queued(orderId)).toHaveLength(0);
  });

  it("Q38: a deletion request after the tick outranks a late job; the person is not re-added anywhere", async () => {
    const mobile = phone();
    await prisma.contact.create({ data: { orgId: orgs[0], phoneE164: mobile, source: "CHAT" } });
    const orderId = await aPaidOrder(mobile, true);
    await onPaymentConfirmed(orderId);
    await new Promise((r) => setTimeout(r, 5));
    expect((await audience.forgetPerson({ phoneE164: mobile })).contacts).toBe(1);
    await runQueued(orderId);
    for (const orgId of orgs) expect(await contactAt(orgId, mobile)).toBeNull();
  });

  it("an unticked box records nothing (spec A1, Q8)", async () => {
    const mobile = phone();
    const orderId = await aPaidOrder(mobile, false);
    await onPaymentConfirmed(orderId);
    expect(await queued(orderId)).toHaveLength(0);
    expect(await contactAt(orgs[0], mobile)).toBeNull();
  });

  it("a replayed job adds nothing, and a STOP sent after the payment outranks the box (D1)", async () => {
    const mobile = phone();
    const orderId = await aPaidOrder(mobile, true);
    await onPaymentConfirmed(orderId);
    await runQueued(orderId);
    const contact = await contactAt(orgs[0], mobile);
    await runQueued(orderId);
    expect(await prisma.consentEvent.count({ where: { contactId: contact!.id } })).toBe(4);

    await audience.recordStop({ sender: orgs[0], contactId: contact!.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `stop-${RUN}` } });
    await runQueued(orderId);
    expect(await audience.may(orgs[0], contact!.id, "WHATSAPP")).toEqual({ yes: false, reason: "STOPPED" });
  });

  it("a buyer already opted in who stops after paying stays stopped when the job runs late (D1)", async () => {
    const mobile = phone();
    const known = await prisma.contact.create({ data: { orgId: orgs[0], phoneE164: mobile, source: "CHAT" }, select: { id: true } });
    await audience.recordOptIn({ sender: orgs[0], contactId: known.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `in-${RUN}` } });
    const orderId = await aPaidOrder(mobile, true);
    await onPaymentConfirmed(orderId);
    await audience.recordStop({ sender: orgs[0], contactId: known.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `late-stop-${RUN}` } });
    await runQueued(orderId);
    expect(await audience.may(orgs[0], known.id, "WHATSAPP")).toEqual({ yes: false, reason: "STOPPED" });
    expect(await audience.may(orgs[0], known.id, "EMAIL")).toEqual({ yes: true });
  });

  it("a STOP sent while the payment was pending outranks the box (Q27)", async () => {
    const mobile = phone();
    const known = await prisma.contact.create({ data: { orgId: orgs[1], phoneE164: mobile, source: "CHAT" }, select: { id: true } });
    const orderId = await aPaidOrder(mobile, true);
    await prisma.order.update({ where: { id: orderId }, data: { createdAt: new Date(Date.now() - 60_000) } });
    await audience.recordStop({ sender: orgs[1], contactId: known.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `paying-stop-${RUN}` } });
    await onPaymentConfirmed(orderId);
    await runQueued(orderId);
    expect(await audience.may(orgs[1], known.id, "WHATSAPP")).toEqual({ yes: false, reason: "STOPPED" });
  });

  it("an existing contact keeps the shop's name for them, and a STOP from before the order is lifted by the tick (Q8)", async () => {
    const mobile = phone();
    const known = await prisma.contact.create({ data: { orgId: orgs[0], phoneE164: mobile, name: "Ashaben", nameSource: "TYPED", source: "UPLOAD" }, select: { id: true } });
    await audience.recordStop({ sender: orgs[0], contactId: known.id, channel: "WHATSAPP", source: "CHAT_KEYWORD", evidence: { messageId: `old-stop-${RUN}` } });
    // A STOP in the order's own millisecond counts as since the tick (Q27); this one must be older.
    await new Promise((r) => setTimeout(r, 5));
    const orderId = await aPaidOrder(mobile, true);
    await onPaymentConfirmed(orderId);
    await runQueued(orderId);
    expect(await contactAt(orgs[0], mobile)).toMatchObject({ id: known.id, name: "Ashaben", email: EMAIL });
    expect(await audience.may(orgs[0], known.id, "WHATSAPP")).toEqual({ yes: true });
  });
});
