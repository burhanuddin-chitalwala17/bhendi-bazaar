import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readUnsubscribe, signUnsubscribe } from "@server/notifications/unsubscribe-token";

const flip = (s: string, at: number) => s.slice(0, at) + (s[at] === "A" ? "B" : "A") + s.slice(at + 1);

describe("unsubscribe token (hub-marketing D3)", () => {
  const before = process.env.NEXTAUTH_SECRET;
  beforeEach(() => {
    process.env.NEXTAUTH_SECRET = "test-secret";
  });
  afterEach(() => {
    process.env.NEXTAUTH_SECRET = before;
  });

  it("reads back the sender, contact, channel and when it was issued", () => {
    const token = signUnsubscribe({ sender: "org-1", contactId: "c-1" }, 1_700_000_000_000);
    expect(readUnsubscribe(token)).toEqual({ sender: "org-1", contactId: "c-1", channel: "EMAIL", issuedAt: 1_700_000_000_000 });
  });

  it("refuses an altered link: body, signature, or an extra part (spec A4)", () => {
    const token = signUnsubscribe({ sender: "org-1", contactId: "c-1" });
    const [body, sig] = token.split(".");
    expect(readUnsubscribe(`${flip(body, 3)}.${sig}`)).toBeNull();
    expect(readUnsubscribe(`${body}.${flip(sig, 3)}`)).toBeNull();
    expect(readUnsubscribe(`${token}.x`)).toBeNull();
    expect(readUnsubscribe("not-a-token")).toBeNull();
    const forged = Buffer.from(JSON.stringify({ s: "org-2", c: "c-1", ch: "EMAIL", i: 1 })).toString("base64url");
    expect(readUnsubscribe(`${forged}.${sig}`)).toBeNull();
  });

  it("refuses a token signed under another secret", () => {
    const token = signUnsubscribe({ sender: "org-1", contactId: "c-1" });
    process.env.NEXTAUTH_SECRET = "rotated";
    expect(readUnsubscribe(token)).toBeNull();
  });
});
