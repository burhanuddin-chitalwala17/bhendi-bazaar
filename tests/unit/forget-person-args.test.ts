/** What the owner types into `forget-person` (meta-foundation Q11): a wrong guess deletes someone else, for good. */
import { describe, expect, it } from "vitest";
import { contactFromArgs } from "@server/channels/person-deletion.service";

describe("forget-person reads who to delete", () => {
  it("a number without its +code is Indian, and one with it is taken as written", () => {
    expect(contactFromArgs(["--whatsapp", "98765 43210"])).toEqual({ platform: "whatsapp", phoneE164: "+919876543210" });
    expect(contactFromArgs(["--whatsapp", "+44 7911 123456"])).toEqual({ platform: "whatsapp", phoneE164: "+447911123456" });
  });

  it("refuses what is not a valid number, rather than guessing a country", () => {
    expect(contactFromArgs(["--whatsapp", "12345"])).toBeNull();
    expect(contactFromArgs(["--whatsapp"])).toBeNull();
  });

  it("a username loses its @, and anything Instagram would not allow is refused", () => {
    expect(contactFromArgs(["--instagram", "@shop.buyer_1"])).toEqual({ platform: "instagram", handle: "shop.buyer_1" });
    expect(contactFromArgs(["--instagram", "two words"])).toBeNull();
    expect(contactFromArgs(["--facebook", "someone"])).toBeNull();
  });
});
