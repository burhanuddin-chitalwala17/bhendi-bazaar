import { describe, expect, it } from "vitest";
import { templateBody } from "@server/channels/providers/meta/whatsapp-messages";
import { actualPaise, namedValues } from "@server/campaigns/whatsapp-delivery.service";
import { WHATSAPP_RATES } from "@server/campaigns/rates";
import { ORDER_UPDATE_TEMPLATES, STARTER_KEY } from "@server/campaigns/campaigns.types";
import { hasProducts, metaDefinition, PRODUCT_SECTION_TITLE, starterTemplates } from "@server/campaigns/templates";

const RATE = WHATSAPP_RATES.paisePerMessage;

describe("what a delivered WhatsApp message cost (whatsapp-sending Q11, Q23)", () => {
  it("charges Meta's category, whatever the send was estimated as", () => {
    expect(actualPaise({ category: "marketing", billable: true }, RATE.UTILITY)).toBe(RATE.MARKETING);
    expect(actualPaise({ category: "utility", billable: true }, RATE.MARKETING)).toBe(RATE.UTILITY);
  });
  it("charges nothing for a service message or one Meta says is not billable", () => {
    expect(actualPaise({ category: "service", billable: true }, 87)).toBe(0);
    expect(actualPaise({ category: "marketing", billable: false }, 87)).toBe(0);
  });
  it("keeps the estimate when Meta names no category, or one with no rate", () => {
    expect(actualPaise({ category: null, billable: null }, 87)).toBe(87);
    expect(actualPaise({ category: "authentication", billable: true }, 12)).toBe(12);
  });
});

describe("a template message's body (whatsapp-sending D2)", () => {
  it("carries our row id for the status, and the blanks as named parameters", () => {
    const body = templateBody({ to: { phone: "919800000000" }, name: "offer", language: "hi", values: namedValues({ PRODUCT: "Kurta", PRICE: 499 }), callbackRef: "row-1" });
    expect(body).toMatchObject({ messaging_product: "whatsapp", to: "919800000000", type: "template", biz_opaque_callback_data: "row-1" });
    expect(body.template).toEqual({
      name: "offer",
      language: { code: "hi" },
      components: [{ type: "body", parameters: [{ type: "text", parameter_name: "product", text: "Kurta" }, { type: "text", parameter_name: "price", text: "499" }] }],
    });
  });
  it("addresses a buyer known only by their WhatsApp id, and sends no components with no blanks", () => {
    const body = templateBody({ to: { bsuid: "IN.123" }, name: "hello", language: "en", values: [], callbackRef: "row-2" });
    expect(body).toMatchObject({ recipient: "IN.123" });
    expect(body).not.toHaveProperty("to");
    expect(body.template).toEqual({ name: "hello", language: { code: "en" } });
  });
  it("carries each quick reply's payload by index, after the body (audience Q33)", () => {
    const body = templateBody({ to: { phone: "91980" }, name: "bb_first_offer", language: "en", values: [{ name: "product", text: "Abaya" }], quickReplies: ["FO_YES:c1", "FO_STOP:c1"], callbackRef: "r" });
    expect((body.template as { components: unknown[] }).components).toEqual([
      { type: "body", parameters: [{ type: "text", parameter_name: "product", text: "Abaya" }] },
      { type: "button", sub_type: "quick_reply", index: "0", parameters: [{ type: "payload", payload: "FO_YES:c1" }] },
      { type: "button", sub_type: "quick_reply", index: "1", parameters: [{ type: "payload", payload: "FO_STOP:c1" }] },
    ]);
  });
  it("opens its products from the MPM button: one titled section of retailer ids, the first as thumbnail (whatsapp-sending Q32)", () => {
    const body = templateBody({ to: { phone: "91980" }, name: "bb_products", language: "en", values: [], products: { title: "Picked for you", retailerIds: ["r1", "r2"] }, callbackRef: "r" });
    expect((body.template as { components: unknown[] }).components).toEqual([
      {
        type: "button",
        sub_type: "mpm",
        index: "0",
        parameters: [
          {
            type: "action",
            action: { thumbnail_product_retailer_id: "r1", sections: [{ title: "Picked for you", product_items: [{ product_retailer_id: "r1" }, { product_retailer_id: "r2" }] }] },
          },
        ],
      },
    ]);
  });
});

describe("the products starter (whatsapp-sending Q32)", () => {
  it("goes to Meta as a marketing template with the text heading and one MPM button Meta requires", () => {
    const products = starterTemplates("2026-12-04").filter((t) => t.key === STARTER_KEY.PRODUCTS);
    expect(products.map((t) => t.language)).toEqual(["EN", "HI"]);
    for (const t of products) {
      expect(hasProducts(t.content)).toBe(true);
      const def = metaDefinition(t);
      expect(def.category).toBe("MARKETING");
      expect(def.components[0]).toMatchObject({ type: "HEADER", format: "TEXT" });
      expect(def.components.at(-1)).toEqual({ type: "BUTTONS", buttons: [{ type: "MPM", text: t.content.buttons[0].text }] });
    }
    expect(Object.values(PRODUCT_SECTION_TITLE).every((title) => title.length <= 24)).toBe(true);
  });
});

describe("the per-event order-update starters (order-updates Q12)", () => {
  it("are utility, one per event in English and Hindi, with no blank at either edge and a sample for every blank", () => {
    const names = Object.values(ORDER_UPDATE_TEMPLATES);
    const starters = starterTemplates("2026-12-04").filter((t) => names.includes(t.name));
    expect(starters).toHaveLength(names.length * 2);
    for (const t of starters) {
      expect(t.category).toBe("UTILITY");
      expect(t.content.footer).toBeNull();
      expect(t.content.body).not.toMatch(/^\{\{|\}\}$/);
      const body = metaDefinition(t).components.find((c) => c.type === "BODY") as { example?: { body_text_named_params: Array<{ param_name: string; example: string }> } };
      for (const p of body.example?.body_text_named_params ?? []) expect(p.example).not.toBe(p.param_name.toUpperCase());
    }
    expect(starters.find((t) => t.name === ORDER_UPDATE_TEMPLATES.SHIPPED && t.language === "EN")?.content.body).toMatch(/^Shipped 🚚 Track: \{\{TRACKING_LINK\}\}/);
  });
});
