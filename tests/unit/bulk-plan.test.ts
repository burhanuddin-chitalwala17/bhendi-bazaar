import { describe, expect, it } from "vitest";

import { catalogueSubject, photoAndTextProblems, planBulk, type BulkSubject } from "@server/channels/bulk-plan";
import { BULK_FIX } from "@server/channels/bulk-publish.types";

const subject = (id: string, over: Partial<BulkSubject> = {}): BulkSubject => ({ id, archived: false, there: false, problems: [], ...over });
const range = (n: number, prefix: string, over: Partial<BulkSubject> = {}) => Array.from({ length: n }, (_, i) => subject(`${prefix}${i}`, over));

describe("bulk publish counts and fix groups (bulk-publish D1)", () => {
  it("counts 300 products as 40 there, 180 ready, 80 needing a fix in four groups (spec A1)", () => {
    const plan = planBulk([
      ...range(40, "there", { there: true, problems: [{ fix: BULK_FIX.NO_DESCRIPTION }] }),
      ...range(180, "ready"),
      ...range(12, "nophoto", { problems: [{ fix: BULK_FIX.NO_PHOTO }] }),
      ...range(8, "small", { problems: [{ fix: BULK_FIX.PHOTO_TOO_SMALL }] }),
      ...range(30, "nodesc", { problems: [{ fix: BULK_FIX.NO_DESCRIPTION }] }),
      ...range(30, "material", { problems: [{ fix: BULK_FIX.MISSING_FACT, fact: "material", label: "Material" }] }),
    ]);
    expect(plan.counts).toEqual({ there: 40, ready: 180, needsFix: 80, leftOut: 0 });
    expect(plan.groups.map((g) => [g.key, g.productIds.length])).toEqual([
      ["missing_fact:material", 30],
      ["no_description", 30],
      ["no_photo", 12],
      ["photo_too_small", 8],
    ]);
    expect(plan.groups[0]).toMatchObject({ fix: BULK_FIX.MISSING_FACT, fact: "material", label: "Material" });
  });

  it("counts each product once, in every group it needs, and never asks an archived one to be fixed (Q4)", () => {
    const plan = planBulk([
      subject("both", { problems: [{ fix: BULK_FIX.NO_PHOTO }, { fix: BULK_FIX.NO_DESCRIPTION }] }),
      subject("gone", { archived: true, there: true, problems: [{ fix: BULK_FIX.NO_PHOTO }] }),
    ]);
    expect(plan.counts).toEqual({ there: 0, ready: 0, needsFix: 1, leftOut: 1 });
    expect(plan.groups.map((g) => g.productIds)).toEqual([["both"], ["both"]]);
  });

  it("a fixed group's products move to ready (spec A2)", () => {
    const before = planBulk(range(30, "m", { problems: [{ fix: BULK_FIX.MISSING_FACT, fact: "material" }] }));
    const after = planBulk(range(30, "m"));
    expect([before.counts.needsFix, after.counts.ready, after.groups]).toEqual([30, 30, []]);
  });

  it("judges the main photo, the first real one, and the description", () => {
    expect(photoAndTextProblems({ description: " ", photos: [] }).map((p) => p.fix)).toEqual([BULK_FIX.NO_PHOTO, BULK_FIX.NO_DESCRIPTION]);
    expect(photoAndTextProblems({ description: "x", photos: [{ aiMade: true, tooSmall: false }] }).map((p) => p.fix)).toEqual([BULK_FIX.AI_ONLY]);
    expect(photoAndTextProblems({ description: "x", photos: [{ aiMade: true, tooSmall: false }, { aiMade: false, tooSmall: true }] }).map((p) => p.fix)).toEqual([BULK_FIX.PHOTO_TOO_SMALL]);
    expect(photoAndTextProblems({ description: "x", photos: [{ aiMade: false, tooSmall: false }, { aiMade: false, tooSmall: true }] })).toEqual([]);
  });
});

describe("WhatsApp's groups from the catalogue's left-out reasons (bulk-publish D4)", () => {
  const item = (state: string, reasonCode: string | null = null, op: string | null = null) => ({ state, op, reasonCode });
  const live = (id: string) => ({ id, archived: false });

  it("lists 12 products left out of the catalogue, grouped by why (spec A5)", () => {
    const subjects = [
      ...Array.from({ length: 5 }, (_, i) => catalogueSubject(live(`p${i}`), item("LEFT_OUT", "no_photo"))),
      ...Array.from({ length: 3 }, (_, i) => catalogueSubject(live(`d${i}`), item("LEFT_OUT", "no_description"))),
      // Being taken off WhatsApp for want of a description: a fix, not ready.
      catalogueSubject(live("leaving"), item("PENDING", "no_description", "DELETE")),
      ...Array.from({ length: 2 }, (_, i) => catalogueSubject(live(`a${i}`), item("LEFT_OUT", "ai_only"))),
      catalogueSubject(live("r"), item("REFUSED")),
      catalogueSubject({ id: "off", archived: true }, item("SENT")),
      catalogueSubject(live("s"), item("SENT")),
      catalogueSubject(live("q"), item("PENDING", null, "UPSERT")),
      catalogueSubject(live("new"), undefined),
    ];
    const plan = planBulk(subjects);
    expect(plan.counts).toEqual({ there: 1, ready: 2, needsFix: 12, leftOut: 1 });
    expect(plan.groups.map((g) => [g.fix, g.productIds.length])).toEqual([
      [BULK_FIX.NO_PHOTO, 5],
      [BULK_FIX.NO_DESCRIPTION, 4],
      [BULK_FIX.AI_ONLY, 2],
      [BULK_FIX.REFUSED, 1],
    ]);
  });
});
