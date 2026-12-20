import { ZodError } from "zod";
import { describe, expect, it } from "vitest";

import { chatPageQuerySchema, chatSwitchSchema } from "@/lib/validation/schemas/chat.schema";

describe("the chat's request schemas (Invariant 4)", () => {
  it("a page names earlier or newer messages, never both, and nothing else", () => {
    expect(chatPageQuerySchema.parse({})).toEqual({});
    expect(chatPageQuerySchema.parse({ before: "m1" })).toEqual({ before: "m1" });
    expect(() => chatPageQuerySchema.parse({ before: "m1", after: "m2" })).toThrow(ZodError);
    expect(() => chatPageQuerySchema.parse({ before: "m1", limit: "500" })).toThrow(ZodError);
  });

  it("a switch says where it went and, optionally, the question open; an unknown field or place is refused (R17)", () => {
    expect(chatSwitchSchema.parse({ to: "FORM", question: "colour" })).toEqual({ to: "FORM", question: "colour" });
    expect(chatSwitchSchema.parse({ to: "CHAT" })).toEqual({ to: "CHAT", question: null });
    expect(() => chatSwitchSchema.parse({ to: "SOMEWHERE" })).toThrow(ZodError);
    expect(() => chatSwitchSchema.parse({ to: "FORM", orgId: "other" })).toThrow(ZodError);
    expect(() => chatSwitchSchema.parse({ to: "FORM", question: "x".repeat(65) })).toThrow(ZodError);
  });
});

import { chatCopyPreviewQuerySchema, chatSetSchema, chatUndoSchema, teamChatSetSchema } from "@/lib/validation/schemas/chat.schema";

const SET_ID = "5f0b1c52-3c4e-4c1a-9f64-0d5d6f6e7a10";

describe("the set's request schema (Invariant 4; listing-chat D3, D6, D7)", () => {
  it("an answers set parses, and origin, paise, a server-owned field or an unknown key are refused", () => {
    const ok = chatSetSchema.parse({ setId: SET_ID, setKind: "ANSWERS", seenVersion: 2, answers: { material: "cotton", packQuantity: 3 }, sources: { material: { askId: "a1" } } });
    expect(ok.answers).toEqual({ material: "cotton", packQuantity: 3 });
    for (const extra of [{ origin: "assistant" }, { pricePaise: 100 }, { slug: "x" }, { orgId: "other" }, { rating: 5 }]) {
      expect(() => chatSetSchema.parse({ setId: SET_ID, setKind: "ANSWERS", seenVersion: 2, answers: { material: "cotton" }, ...extra })).toThrow(ZodError);
    }
    expect(() => chatSetSchema.parse({ setId: SET_ID, setKind: "ANSWERS", seenVersion: 2, answers: { material: "cotton" }, sources: { material: { askId: "a1", origin: "copy" } } })).toThrow(ZodError);
  });

  it("each kind carries what it is for: a numbers set cannot smuggle an answer, a copy names a source and no values (A5, A6)", () => {
    expect(() => chatSetSchema.parse({ setId: SET_ID, setKind: "NUMBERS", seenVersion: 0, numbers: { price: 150 }, answers: { material: "silk" } })).toThrow(ZodError);
    expect(() => chatSetSchema.parse({ setId: SET_ID, setKind: "ANSWERS", seenVersion: 0, numbers: { price: 150 } })).toThrow(ZodError);
    expect(() => chatSetSchema.parse({ setId: SET_ID, setKind: "COPY", seenVersion: 0 })).toThrow(ZodError);
    expect(() => chatSetSchema.parse({ setId: SET_ID, setKind: "COPY", seenVersion: 0, fromProductId: "p1", answers: { material: "silk" } })).toThrow(ZodError);
    expect(chatSetSchema.parse({ setId: SET_ID, setKind: "COPY", seenVersion: 0, fromProductId: "p1", keys: ["material"] }).fromProductId).toBe("p1");
    expect(() => chatSetSchema.parse({ setId: SET_ID, setKind: "ANSWERS", seenVersion: 0 })).toThrow(ZodError);
  });

  it("numbers are rupees with two places at most, positive, whole-number stock with one row a location, and a short setId is refused (D7)", () => {
    const numbers = (n: object) => ({ setId: SET_ID, setKind: "NUMBERS", seenVersion: 0, numbers: n });
    expect(chatSetSchema.parse(numbers({ price: 150.5, weightGrams: 300, packQuantity: 3, stock: [{ orgAddressId: "l1", quantity: 5, seenQuantity: 4 }] }))).toBeTruthy();
    expect(() => chatSetSchema.parse(numbers({ price: 150.555 }))).toThrow(ZodError);
    expect(() => chatSetSchema.parse(numbers({ price: -1 }))).toThrow(ZodError);
    expect(() => chatSetSchema.parse(numbers({ stock: [{ orgAddressId: "l1", quantity: 1.5 }] }))).toThrow(ZodError);
    expect(() => chatSetSchema.parse(numbers({ stock: [{ orgAddressId: "l1", quantity: 1 }, { orgAddressId: "l1", quantity: 2 }] }))).toThrow(ZodError);
    expect(() => chatSetSchema.parse({ ...numbers({ price: 5 }), setId: "x" })).toThrow(ZodError);
  });

  it("the team's twin needs the reason the shop will read; undo and copy-preview are strict (R14)", () => {
    const base = { setId: SET_ID, setKind: "ANSWERS", seenVersion: 1, answers: { material: "cotton" } };
    expect(() => teamChatSetSchema.parse(base)).toThrow(ZodError);
    expect(teamChatSetSchema.parse({ ...base, reason: "Fixing the fabric" }).reason).toBe("Fixing the fabric");
    expect(chatUndoSchema.parse({ messageId: "m1", seenVersion: 3 })).toEqual({ messageId: "m1", seenVersion: 3 });
    expect(() => chatUndoSchema.parse({ messageId: "m1", seenVersion: 3, reason: "x" })).toThrow(ZodError);
    expect(() => chatCopyPreviewQuerySchema.parse({})).toThrow(ZodError);
    expect(chatCopyPreviewQuerySchema.parse({ from: "p1" })).toEqual({ from: "p1" });
  });
});
