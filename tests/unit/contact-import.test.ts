import { describe, expect, it } from "vitest";

import { guessColumns, readImportRows } from "@server/audience/contact-import";

describe("a file of contacts (audience Q15)", () => {
  it("finds the phone, name and email columns by their headings, and none without a phone (ux.md: Refused)", () => {
    expect(guessColumns(["name", "phone", "e-mail"])).toEqual({ phone: "phone", name: "name", email: "e-mail" });
    expect(guessColumns(["whatsapp", "customer"])).toEqual({ phone: "whatsapp", name: null, email: null });
    expect(guessColumns(["name", "email"])).toBeNull();
  });

  it("skips and counts an invalid number, and merges the same number into one contact (spec A3)", () => {
    const { rows, skipped } = readImportRows(
      [
        { cells: { phone: "98765 43210", name: "" } },
        { cells: { phone: "+91 98765-43210", name: "Ayesha", email: "AY@X.IN" } },
        { cells: { phone: "123", name: "Bad" } },
        { cells: { name: "Nobody" } },
      ],
      { phone: "phone", name: "name", email: "email" },
    );
    expect(skipped).toBe(2);
    expect(rows).toEqual([{ phone: "+919876543210", name: "Ayesha", email: "ay@x.in" }]);
  });

  it("drops an email that is not one", () => {
    expect(readImportRows([{ cells: { p: "9876543210", e: "nope" } }], { phone: "p", name: null, email: "e" }).rows[0].email).toBeNull();
  });
});
