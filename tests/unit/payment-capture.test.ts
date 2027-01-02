/**
 * A payment left authorised is refunded by Razorpay, so the store must ask for capture on every
 * order and write paid only for a captured payment — the browser's signature is issued earlier.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("the gateway adapter", () => {
  let repo: typeof import("@server/payments/providers/razorpay/razorpay.repository").razorpayRepository;

  beforeAll(async () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_key";
    process.env.RAZORPAY_KEY_SECRET = "secret";
    vi.resetModules();
    vi.doUnmock("@server/payments/providers/razorpay/razorpay.repository");
    ({ razorpayRepository: repo } = await import("@server/payments/providers/razorpay/razorpay.repository"));
  });

  afterEach(() => vi.unstubAllGlobals());

  it("asks for automatic capture on every gateway order, whatever the dashboard says", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: "order_rzp_1", amount: 66872, currency: "INR" })));
    vi.stubGlobal("fetch", fetch);

    await repo.createOrder({ amount: 66872, currency: "INR", localOrderId: "order-1" });

    const body = JSON.parse(String((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.payment).toEqual({
      capture: "automatic",
      capture_options: { automatic_expiry_period: 12, manual_expiry_period: 12, refund_speed: "normal" },
    });
  });

  it("reads one payment as captured or not, with its order and amount", async () => {
    const answer = (status: string) =>
      vi.fn(async () => new Response(JSON.stringify({ id: "pay_1", order_id: "order_rzp_1", amount: 66872, status })));
    vi.stubGlobal("fetch", answer("captured"));
    expect(await repo.fetchPayment("pay_1")).toEqual({ gatewayOrderId: "order_rzp_1", amount: 66872, captured: true });
    vi.stubGlobal("fetch", answer("authorized"));
    expect((await repo.fetchPayment("pay_1")).captured).toBe(false);
  });

  it("throws when the gateway cannot be asked, rather than guessing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 502 })));
    await expect(repo.fetchPayment("pay_1")).rejects.toThrow(/502/);
  });

  it("marks a 4xx as not worth retrying, since it will answer the same", async () => {
    const { NonRetryableError } = await import("@server/shared/retry");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    await expect(repo.fetchPayment("pay_1")).rejects.toBeInstanceOf(NonRetryableError);
  });
});

describe("the browser return", () => {
  const getOrderById = vi.fn();
  const confirmPaid = vi.fn();
  const onPaymentConfirmed = vi.fn();
  const fetchPayment = vi.fn();
  const recordUnmatched = vi.fn();
  const attachGatewayOrder = vi.fn();
  const createOrder = vi.fn();
  let paymentService: typeof import("@server/payments/payment.service").paymentService;

  const pending = {
    id: "order-1",
    status: "pending_payment",
    paymentStatus: "pending",
    paymentId: null,
    gatewayOrderId: "order_rzp_1",
    grandTotal: 66872,
  };
  const browser = { localOrderId: "order-1", gatewayOrderId: "order_rzp_1", paymentId: "pay_1", signature: "sig" };

  beforeAll(async () => {
    vi.resetModules();
    vi.doMock("@server/checkout/order.service", () => ({
      orderService: { getOrderById: (id: string) => getOrderById(id), onPaymentConfirmed: (id: string) => onPaymentConfirmed(id) },
    }));
    vi.doMock("@server/checkout/order.repository", () => ({
      orderRepository: {
        confirmPaid: (id: string, p: string) => confirmPaid(id, p),
        attachGatewayOrder: (id: string, g: string) => attachGatewayOrder(id, g),
      },
    }));
    vi.doMock("@server/payments/refund.service", () => ({
      refundService: { recordUnmatched: (row: unknown) => recordUnmatched(row) },
    }));
    vi.doMock("@server/payments/providers/razorpay/razorpay.repository", () => ({
      razorpayRepository: {
        verifyPayment: vi.fn(async () => ({ isValid: true })),
        fetchPayment: (id: string) => fetchPayment(id),
        createOrder: (input: unknown) => createOrder(input),
      },
    }));
    ({ paymentService } = await import("@server/payments/payment.service"));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    getOrderById.mockResolvedValue({ ...pending });
    confirmPaid.mockResolvedValue(true);
    attachGatewayOrder.mockResolvedValue(true);
    createOrder.mockResolvedValue({ gatewayOrderId: "order_rzp_new", amount: 66872, currency: "INR", provider: "razorpay" });
  });

  it("does not write paid for a payment that is only authorised", async () => {
    fetchPayment.mockResolvedValue({ gatewayOrderId: "order_rzp_1", amount: 66872, captured: false });

    const result = await paymentService.confirmPayment(browser);

    expect(result).toMatchObject({ awaitingCapture: true, paymentStatus: "pending" });
    expect(confirmPaid).not.toHaveBeenCalled();
    expect(onPaymentConfirmed).not.toHaveBeenCalled();
  });

  it("writes paid for a captured payment of the order's amount", async () => {
    fetchPayment.mockResolvedValue({ gatewayOrderId: "order_rzp_1", amount: 66872, captured: true });

    const result = await paymentService.confirmPayment(browser);

    expect(result).toMatchObject({ paymentStatus: "paid", alreadyConfirmed: false });
    expect(confirmPaid).toHaveBeenCalledWith("order-1", "pay_1");
  });

  it("refuses a captured payment whose amount differs from the order total", async () => {
    fetchPayment.mockResolvedValue({ gatewayOrderId: "order_rzp_1", amount: 100, captured: true });

    await expect(paymentService.confirmPayment(browser)).rejects.toThrow(/amount/i);
    expect(confirmPaid).not.toHaveBeenCalled();
  });

  it("refuses a payment the gateway places on a different order", async () => {
    fetchPayment.mockResolvedValue({ gatewayOrderId: "order_rzp_OTHER", amount: 66872, captured: true });

    await expect(paymentService.confirmPayment(browser)).rejects.toThrow(/does not belong/i);
    expect(confirmPaid).not.toHaveBeenCalled();
  });

  it("refuses an authorised payment whose gateway order is not this order's, before answering", async () => {
    fetchPayment.mockResolvedValue({ gatewayOrderId: "order_rzp_A", amount: 66872, captured: false });
    getOrderById.mockResolvedValue({ ...pending, gatewayOrderId: "order_rzp_B" });

    await expect(
      paymentService.confirmPayment({ ...browser, gatewayOrderId: "order_rzp_A" }),
    ).rejects.toThrow(/does not belong/i);
  });

  it("answers already-confirmed when the webhook won while the payment still read authorised", async () => {
    fetchPayment.mockResolvedValue({ gatewayOrderId: "order_rzp_1", amount: 66872, captured: false });
    getOrderById.mockResolvedValue({ ...pending, paymentStatus: "paid", paymentId: "pay_1" });

    expect(await paymentService.confirmPayment(browser)).toMatchObject({ paymentStatus: "paid", alreadyConfirmed: true });
  });

  it("leaves confirmation to the webhook when the gateway cannot be asked, rather than erroring", async () => {
    fetchPayment.mockRejectedValue(new Error("Razorpay payment lookup failed with 502"));

    const result = await paymentService.confirmPayment(browser);

    expect(result).toMatchObject({ awaitingCapture: true, lookupFailed: true });
    expect(fetchPayment).toHaveBeenCalledTimes(2);
    expect(confirmPaid).not.toHaveBeenCalled();
  });

  it("records a captured payment for a released order as owed back, with the gateway's amount (Q12)", async () => {
    fetchPayment.mockResolvedValue({ gatewayOrderId: "order_rzp_1", amount: 66872, captured: true });
    confirmPaid.mockResolvedValue(false);
    getOrderById.mockResolvedValueOnce({ ...pending }).mockResolvedValueOnce({ ...pending, status: "expired" });
    recordUnmatched.mockResolvedValue(true);

    expect(await paymentService.confirmPayment(browser)).toMatchObject({ recordedUnmatched: true });
    expect(recordUnmatched).toHaveBeenCalledWith({ orderId: "order-1", gatewayPaymentId: "pay_1", amountPaise: 66872 });
  });

  it("never asks the gateway on the webhook path, which carries its own captured amount", async () => {
    await paymentService.confirmFromWebhookEvent({
      id: "pay_1",
      order_id: "order_rzp_1",
      amount: 66872,
      notes: { localOrderId: "order-1" },
    });
    expect(fetchPayment).not.toHaveBeenCalled();
    expect(confirmPaid).toHaveBeenCalledWith("order-1", "pay_1");
  });
});

describe("opening a payment", () => {
  const getOrderById = vi.fn();
  const attachGatewayOrder = vi.fn();
  const createOrder = vi.fn();
  let paymentService: typeof import("@server/payments/payment.service").paymentService;

  const fresh = {
    id: "order-1",
    userId: "user-1",
    status: "pending_payment",
    paymentStatus: "pending",
    gatewayOrderId: null,
    grandTotal: 66872,
  };

  beforeAll(async () => {
    vi.resetModules();
    vi.doMock("@server/checkout/order.service", () => ({
      orderService: { getOrderById: (id: string) => getOrderById(id), onPaymentConfirmed: vi.fn() },
    }));
    vi.doMock("@server/checkout/order.repository", () => ({
      orderRepository: { attachGatewayOrder: (id: string, g: string) => attachGatewayOrder(id, g) },
    }));
    vi.doMock("@server/payments/refund.service", () => ({ refundService: {} }));
    vi.doMock("@server/payments/providers/razorpay/razorpay.repository", () => ({
      razorpayRepository: { createOrder: (input: unknown) => createOrder(input) },
    }));
    ({ paymentService } = await import("@server/payments/payment.service"));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    getOrderById.mockResolvedValue({ ...fresh });
    attachGatewayOrder.mockResolvedValue(true);
    createOrder.mockResolvedValue({ gatewayOrderId: "order_rzp_1", amount: 66872, currency: "INR", provider: "razorpay" });
  });

  it("opens one bill for the owner's pending order, for its persisted total", async () => {
    await paymentService.createPaymentOrder({ localOrderId: "order-1" }, { userId: "user-1" });
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({ amount: 66872, localOrderId: "order-1" }));
    expect(attachGatewayOrder).toHaveBeenCalledWith("order-1", "order_rzp_1");
  });

  it("hides another buyer's order, including from a signed-out caller", async () => {
    for (const userId of ["user-2", null]) {
      await expect(paymentService.createPaymentOrder({ localOrderId: "order-1" }, { userId })).rejects.toThrow(/not found/i);
    }
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("refuses an expired order, so nobody pays for goods already released", async () => {
    getOrderById.mockResolvedValue({ ...fresh, status: "expired" });
    await expect(paymentService.createPaymentOrder({ localOrderId: "order-1" }, { userId: "user-1" })).rejects.toThrow(/expired/i);
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("never opens a second bill for an order that has one", async () => {
    getOrderById.mockResolvedValue({ ...fresh, gatewayOrderId: "order_rzp_0" });
    await expect(paymentService.createPaymentOrder({ localOrderId: "order-1" }, { userId: "user-1" })).rejects.toThrow(/already open/i);
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("refuses when a racing request attached its bill first", async () => {
    attachGatewayOrder.mockResolvedValue(false);
    await expect(paymentService.createPaymentOrder({ localOrderId: "order-1" }, { userId: "user-1" })).rejects.toThrow(/already open/i);
  });
});
