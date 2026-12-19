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
