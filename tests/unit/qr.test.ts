/**
 * The QR encoder behind the Status handoff's "Open this on your phone" (whatsapp-status-kit D3, spec A3).
 * Reed–Solomon against the standard's worked examples; whole symbols against matrices made by segno, an
 * independent encoder, at a fixed mask (tests/fixtures/qr/segno-level-m.json). segno pads a byte-aligned stream
 * with a whole zero byte where ISO 18004 7.4.10 adds none, so the fixture was made with that one line corrected.
 */
import { describe, expect, it } from "vitest";
import vectors from "../fixtures/qr/segno-level-m.json";
import { maskPenalty, qrMatrix, reedSolomon } from "@server/shared/qr";

const rows = (m: boolean[][]) => m.map((r) => r.map((d) => (d ? "1" : "0")).join(""));

describe("Reed–Solomon codewords", () => {
  it("match ISO/IEC 18004 Annex I's 01234567 at 1-M", () => {
    const data = [16, 32, 12, 86, 97, 128, 236, 17, 236, 17, 236, 17, 236, 17, 236, 17];
    expect(reedSolomon(data, 10)).toEqual([165, 36, 212, 193, 237, 54, 199, 135, 44, 85]);
  });

  it("match HELLO WORLD at 1-Q", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236];
    expect(reedSolomon(data, 13)).toEqual([168, 72, 22, 82, 217, 54, 156, 0, 46, 15, 180, 122, 16]);
  });
});

describe("a QR code for the handoff page's URL (spec A3)", () => {
  for (const v of vectors) {
    it(`draws version ${v.version}, mask ${v.mask}, module for module as segno does`, () => {
      expect(rows(qrMatrix(v.text, v.mask))).toEqual(v.rows);
    });
  }

  it("picks the mask with the lowest penalty when none is forced", () => {
    const text = vectors[1].text;
    const chosen = maskPenalty(qrMatrix(text));
    for (let k = 0; k < 8; k++) expect(chosen).toBeLessThanOrEqual(maskPenalty(qrMatrix(text, k)));
  });

  it("refuses a text longer than version 10 holds", () => {
    expect(() => qrMatrix("x".repeat(300))).toThrow(RangeError);
  });
});
