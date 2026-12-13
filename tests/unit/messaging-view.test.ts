/** whatsapp-sending unit 4: the Messaging page's states and the template editor's pure parts (ux.md state matrices). */
import { describe, expect, it } from "vitest";

import { draftFrom, fillSample, hoursSummary, spendView, starterProgress, statusLine } from "@/components/campaigns/messaging-view";
import { messagingLimitSchema, newTemplateSchema } from "@/lib/validation/schemas/messaging.schema";
import { marketingLeftOf, spendStateOf } from "@server/campaigns/messaging-page.service";
import { DEFAULT_ADVANCED, DEFAULT_HOURS } from "@server/campaigns/messaging-rules";
import type { MessagingPageDTO, MonthSpendDTO, TemplateDTO } from "@server/campaigns/campaigns.types";

const spend = (over: Partial<MonthSpendDTO>): MonthSpendDTO => ({ month: "2026-12", spentPaise: 0, reservedPaise: 0, limitPaise: 100_000, heldCount: 0, ...over });
const page = (s: MonthSpendDTO, limitSet = true): MessagingPageDTO => ({
  settings: { limitPaise: s.limitPaise, limitSet, hours: DEFAULT_HOURS, orderUpdatesOnWhatsApp: false, alerts: { priceDrop: false, backInStock: false, cartLeft: false, auctions: false }, version: 1, ...DEFAULT_ADVANCED },
  spend: s,
  spendState: spendStateOf(limitSet, s),
  marketingLeft: marketingLeftOf(s),
  heldPaise: 0,
  connected: true,
  rating: null,
  approvedTemplates: 0,
  defaults: DEFAULT_ADVANCED,
});
const template = (over: Partial<TemplateDTO>): TemplateDTO => ({
  id: "t1", name: "bb_offer", language: "EN", category: "MARKETING", status: "APPROVED", rejectionReason: null, pricePaise: 87, starterKey: "offer",
  content: { header: "Sale", body: "Hi {{CUSTOMER_NAME}}, {{PRODUCT}} is in.", footer: "Reply STOP to stop", buttons: [{ kind: "QUICK_REPLY", text: "Show me" }] },
  archived: false, ...over,
});

describe("Messaging page spend card (ux.md state matrix)", () => {
  it("shows the amount against the limit with what is left (spec A1)", () => {
    const v = spendView(page(spend({ spentPaise: 21_200 })));
    expect(v.line).toBe("₹212 of ₹1,000 this month");
    expect(v.sub).toBe("about 905 marketing messages left");
    expect(v.action).toBe("Change limit");
  });

  it("asks for a limit before the first paid send (first use, R2)", () => {
    const v = spendView(page(spend({ limitPaise: null }), false));
    expect(v.line).toBe("Set a monthly limit before sending offers.");
    expect(v.action).toBe("Set limit");
  });

  it("turns amber at 80%, counting what is reserved", () => {
    expect(spendStateOf(true, spend({ spentPaise: 70_000, reservedPaise: 9_999 }))).toBe("OK");
    expect(spendStateOf(true, spend({ spentPaise: 70_000, reservedPaise: 10_000 }))).toBe("NEAR");
  });

  it("at the limit says how many are held and offers Raise limit (spec A3)", () => {
    const v = spendView(page(spend({ spentPaise: 100_000, heldCount: 64 })));
    expect(v.line).toBe("Limit reached · 64 messages held");
    expect(v.action).toBe("Raise limit");
    expect(spendStateOf(true, spend({ spentPaise: 10, heldCount: 1 }))).toBe("AT_LIMIT");
  });

  it("with No limit shows only this month's spend", () => {
    expect(spendView(page(spend({ limitPaise: null, spentPaise: 21_200 }))).line).toBe("₹212 this month · No limit");
    expect(marketingLeftOf(spend({ limitPaise: null }))).toBeNull();
  });
});

describe("settings refusals (ux.md: Refused)", () => {
  it("refuses a limit under ₹100 and a fractional paisa", () => {
    expect(messagingLimitSchema.safeParse({ limitPaise: 9_999, version: 0 }).error?.issues[0].message).toBe("The lowest limit is ₹100.");
    expect(messagingLimitSchema.safeParse({ limitPaise: 10_000.5, version: 0 }).success).toBe(false);
    expect(messagingLimitSchema.safeParse({ limitPaise: null, version: 3 }).success).toBe(true);
    expect(messagingLimitSchema.safeParse({ limitPaise: 1_000_000_000, version: 0 }).error?.issues[0].message).toBe("The highest limit is ₹99,99,999.");
    expect(messagingLimitSchema.safeParse({ version: 0 }).error?.issues[0].message).toBe("Pick an amount or No limit.");
  });
});

describe("shop hours summary (ux.md journey 4)", () => {
  it("reads the default as Mon–Sat 10 am–9 pm", () => {
    expect(hoursSummary(DEFAULT_HOURS)).toBe("Mon–Sat 10 am–9 pm");
    expect(hoursSummary({ ...DEFAULT_HOURS, SAT: { open: "11:30", close: "18:00" } })).toBe("Mon–Fri 10 am–9 pm, Sat 11:30 am–6 pm");
  });
});

describe("templates (ux.md Templates state matrix)", () => {
  it("counts starters still with WhatsApp, and none once all are answered (first use)", () => {
    const list = [template({ status: "SUBMITTING" }), template({ id: "t2", status: "APPROVED" }), template({ id: "t3", status: "IN_REVIEW" }), template({ id: "t4", starterKey: null, status: "IN_REVIEW" })];
    expect(starterProgress(list)).toEqual({ done: 1, total: 3 });
    expect(starterProgress([template({})])).toBeNull();
  });

  it("says why a template was rejected", () => {
    expect(statusLine(template({ status: "REJECTED", rejectionReason: "it reads like a promotion" }))).toBe("Rejected · WhatsApp says it reads like a promotion");
  });

  it("copies a starter into an editable draft without our footer, which submits as a valid template (spec A5)", () => {
    const draft = draftFrom(template({}));
    expect(draft).toEqual({ title: "offer copy", language: "EN", category: "MARKETING", header: "Sale", body: "Hi {{CUSTOMER_NAME}}, {{PRODUCT}} is in.", buttons: [{ kind: "QUICK_REPLY", text: "Show me" }] });
    expect(newTemplateSchema.safeParse(draft).success).toBe(true);
  });

  it("drops the products starter's button from a copy: a shop's own template carries none (whatsapp-sending Q32)", () => {
    const draft = draftFrom(template({ name: "bb_products", content: { header: "New in", body: "Hi {{CUSTOMER_NAME}}!", footer: null, buttons: [{ kind: "PRODUCTS", text: "View items" }] } }));
    expect(draft.buttons).toEqual([]);
    expect(newTemplateSchema.safeParse(draft).success).toBe(true);
  });

  it("refuses a blank at the very start, as the server does (editor refused)", () => {
    const result = newTemplateSchema.safeParse({ ...draftFrom(null), title: "x", body: "{{PRODUCT}} is here" });
    expect(result.error?.issues[0].message).toBe("WhatsApp doesn't allow a blank at the start or end");
  });

  it("fills the preview with sample values", () => {
    expect(fillSample("Hi {{CUSTOMER_NAME}}, {{PRODUCT}} at {{PRICE}}")).toBe("Hi Asha, Silk kurta at ₹1,299");
  });
});
