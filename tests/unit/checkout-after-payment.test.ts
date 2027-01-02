/**
 * payment-confirmation Q5: once the gateway reports success the money is taken, so checkout always
 * lands on the order page and never offers Pay again — a verify error used to re-enable it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ApiError } from "@/lib/api-error";

const push = vi.fn();
const confirmPayment = vi.fn();
const removeLines = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null }) }));
vi.mock("@/components/product/stockApiClient", () => ({
  stockApiClient: { check: vi.fn().mockResolvedValue({ available: true, items: [] }) },
}));
vi.mock("@/components/order/orderApiClient", () => ({
  orderApiClient: { createOrderWithShipments: vi.fn().mockResolvedValue({ id: "order-1", code: "BB-1", grandTotal: 66872 }) },
}));
vi.mock("@/store/cartStore", () => ({ useCartStore: { getState: () => ({ removeLines }) } }));
vi.mock("@/components/checkout/paymentGatewayApiClient", () => ({
  paymentGatewayApiClient: {
    createPaymentOrder: vi.fn().mockResolvedValue({ gatewayOrderId: "order_rzp_1", amount: 66872, currency: "INR", provider: "razorpay" }),
    confirmPayment: (input: unknown) => confirmPayment(input),
    abandon: vi.fn(),
  },
}));
vi.mock("@/components/checkout/razorpay-checkout", () => ({
  openRazorpayCheckout: async (_order: unknown, options: { onSuccess: (r: unknown) => Promise<void> }) =>
    options.onSuccess({ razorpay_order_id: "order_rzp_1", razorpay_payment_id: "pay_1", razorpay_signature: "sig" }),
}));

const { useCheckoutPayment } = await import("@/components/checkout/hooks/useCheckoutPayment");

const input = {
  shippingGroups: [{ groupId: "g", orgId: "o", orgName: "O", fromPincode: "1", fromCity: "c", fromState: "s", items: [{ productId: "p", quantity: 1 }], selectedRate: { quote: "q" } }],
  totals: { itemsTotal: 0, shippingTotal: 0, discount: 0, grandTotal: 66872 },
  address: { fullName: "A", email: "a@example.com", mobile: "9" },
  paymentMethod: "razorpay",
  paymentStatus: "pending",
  isBuyNow: false,
} as never;

async function pay() {
  const hook = renderHook(() => useCheckoutPayment());
  await act(async () => {
    await hook.result.current.processPaymentWithShipments(input);
  });
  return hook.result;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 1000 });
});

describe("after the gateway reports success", () => {
  it("rechecks while the capture is pending, then opens the order page", async () => {
    confirmPayment
      .mockResolvedValueOnce({ orderId: "order-1", paymentStatus: "pending", alreadyConfirmed: false, awaitingCapture: true })
      .mockResolvedValueOnce({ orderId: "order-1", paymentStatus: "paid", alreadyConfirmed: false });

    await pay();

    expect(confirmPayment).toHaveBeenCalledTimes(2);
    expect(removeLines).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/order/order-1");
  });

  it("does not recheck after a failed gateway lookup", async () => {
    confirmPayment.mockResolvedValue({ orderId: "order-1", paymentStatus: "pending", alreadyConfirmed: false, awaitingCapture: true, lookupFailed: true });

    await pay();

    expect(confirmPayment).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/order/order-1");
  });

  it("still opens the order page when verify fails, and never re-enables Pay", async () => {
    confirmPayment.mockRejectedValue(new ApiError("Too many requests", 429, []));

    const result = await pay();

    expect(push).toHaveBeenCalledWith("/order/order-1");
    expect(removeLines).toHaveBeenCalled();
    expect(result.current.isProcessing).toBe(true);
  });
});
