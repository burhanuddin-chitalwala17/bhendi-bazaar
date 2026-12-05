// A product lighter than 100 g still gets a delivery answer: the route bills every parcel at
// 1 kg or more, so the carrier's 0.1 kg minimum can never be reached from here.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getRates = vi.hoisted(() =>
  vi.fn(async () => ({ success: true, rates: [{ estimatedDays: 3 }], fromPincode: "400001", toPincode: "110001" })),
);

vi.mock("@/lib/admin-auth", () => ({ optionalActiveSession: vi.fn(async () => null) }));
vi.mock("@/lib/rate-limit", () => ({ limitRequest: vi.fn(async () => null) }));
vi.mock("@server/shipping", () => ({
  initializeShippingModule: vi.fn(),
  shippingOrchestrator: { getProviderCount: () => 1, getRatesFromAllProviders: getRates },
}));
vi.mock("@server/shipping/rate-quote.service", () => ({ signRateQuote: () => "signed" }));

import { POST } from "@/app/api/shipping/rates/route";

const ask = (weight?: number) =>
  POST(
    new NextRequest("https://example.test/api/shipping/rates", {
      method: "POST",
      body: JSON.stringify({ fromPincode: "400001", toPincode: "110001", weight }),
    }),
  );

beforeEach(() => getRates.mockClear());

describe("POST /api/shipping/rates", () => {
  it("quotes a 50 g product, billed at the 1 kg floor", async () => {
    const response = await ask(0.05);
    expect(response.status).toBe(200);
    expect(getRates).toHaveBeenCalledWith(expect.objectContaining({ weight: 1 }), expect.anything());
  });

  it("still refuses a weight of zero or less", async () => {
    expect((await ask(0)).status).toBe(400);
    expect((await ask(-1)).status).toBe(400);
  });
});
