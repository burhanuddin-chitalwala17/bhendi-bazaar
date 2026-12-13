import { describe, expect, it } from "vitest";

import { fromLocalInput, ownBlanks, previewOf, toLocalInput } from "@/components/campaigns/campaign-view";
import { CAMPAIGNS_UI_COPY } from "@/components/campaigns/campaigns-copy";

describe("whatsapp-campaigns unit 3: the editor's and review sheet's words", () => {
  it("puts the count and a whole-rupee estimate, never rounded down, on the button (spec A1, ux.md journey 1)", () => {
    expect(CAMPAIGNS_UI_COPY.sendTo(104, 8_944)).toBe("Send to 104 · about ₹90");
    expect(CAMPAIGNS_UI_COPY.sendTo(104, 9_000)).toBe("Send to 104 · about ₹90");
    expect(CAMPAIGNS_UI_COPY.cost(86, 8_944)).toBe("about ₹0.86 each · about ₹90 in all");
    expect(CAMPAIGNS_UI_COPY.skipped(16, 9, 4, 3)).toBe("16 skipped: 9 not opted in, 4 stopped, 3 messaged too often this week");
  });

  it("reads the picked minute as IST whatever the browser's zone, and shows it back (Q13)", () => {
    expect(fromLocalInput("2026-12-11T19:00")?.toISOString()).toBe("2026-12-11T13:30:00.000Z");
    expect(toLocalInput("2026-12-11T13:30:00.000Z")).toBe("2026-12-11T19:00");
    expect(fromLocalInput("")).toBeNull();
  });

  it("asks the shop only for its own blanks and previews the message as a customer reads it (R1, Q5)", () => {
    const body = "Hi {{customer_name}}! {{PRODUCT}} is in at {{shop_name}}.";
    expect(ownBlanks(body)).toEqual(["product"]);
    expect(previewOf(body, {}, "Noor", "Farida")).toBe("Hi Farida! [product] is in at Noor.");
    expect(previewOf(body, { product: "Eid kurtas" }, "Noor", "Farida")).toBe("Hi Farida! Eid kurtas is in at Noor.");
  });
});
