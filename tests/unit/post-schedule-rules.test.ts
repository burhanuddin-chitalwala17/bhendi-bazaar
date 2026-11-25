/** Scheduling's pure rules (social-selling/post-composer D1, D3, D9; spec R2, R4, R7, R8; Q4, Q5). */
import { describe, expect, it } from "vitest";
import { postScheduleSchema } from "@/lib/validation/schemas/post.schema";
import { captionProblem, countHashtags, postShape, scheduleTimeProblem, worstDestination } from "@server/social/post-rules";
import { POST_COPY, POST_PUBLISH_ATTEMPTS_MAX } from "@server/social/post.types";
import { publishDueSpec } from "@server/social/post-publish.job";
import { fromIndiaMinute, indiaWeekStart } from "@server/shared/india-time";

describe("post scheduling rules", () => {
  it("derives the shape from the media, never asks it: post, carousel, reel, or a mix that is none (spec R2)", () => {
    expect(postShape(["IMAGE"])).toBe("IMAGE");
    expect(postShape(["IMAGE", "IMAGE"])).toBe("CAROUSEL");
    expect(postShape(["VIDEO"])).toBe("REEL");
    expect(postShape(["IMAGE", "VIDEO"])).toBe("MIXED");
    expect(postShape(["VIDEO", "VIDEO"])).toBe("MIXED");
    expect(postShape(["OTHER"])).toBe("MIXED");
    expect(postShape([])).toBe("MIXED");
  });

  it("counts hashtags as typed and refuses over 2,200 characters or 30 hashtags (spec R4, Q4)", () => {
    expect(countHashtags("New #eid arrivals #kurta_set #ईद and # alone")).toBe(3);
    expect(captionProblem(`${"#t ".repeat(30)}`)).toBeNull();
    expect(captionProblem(`${"#t ".repeat(31)}`)).toBe(POST_COPY.tooManyHashtags);
    expect(captionProblem("x".repeat(2_200))).toBeNull();
    expect(captionProblem("x".repeat(2_201))).toBe(POST_COPY.captionTooLong);
  });

  it("takes now or any minute up to 60 days ahead, nothing past (spec R7, Q5)", () => {
    const now = new Date("2026-11-25T10:00:30.000Z");
    expect(scheduleTimeProblem(new Date("2026-11-25T10:00:00.000Z"), now)).toBeNull();
    expect(scheduleTimeProblem(new Date("2026-11-25T09:59:00.000Z"), now)).toBe(POST_COPY.timeInPast);
    expect(scheduleTimeProblem(new Date(now.getTime() + 60 * 86_400_000), now)).toBeNull();
    expect(scheduleTimeProblem(new Date(now.getTime() + 60 * 86_400_000 + 60_000), now)).toBe(POST_COPY.timeTooFar);
  });

  it("reads a picked minute as IST and stores UTC, at the fixed +05:30 (spec R7)", () => {
    expect(fromIndiaMinute("2026-11-28T18:00").toISOString()).toBe("2026-11-28T12:30:00.000Z");
    expect(fromIndiaMinute("2026-11-29T01:00").toISOString()).toBe("2026-11-28T19:30:00.000Z");
    expect(postScheduleSchema.safeParse({ version: 0, at: "2026-11-28T18:00" }).success).toBe(true);
    expect(postScheduleSchema.safeParse({ version: 0, at: null }).success).toBe(true);
    expect(postScheduleSchema.safeParse({ version: 0, at: "2026-11-28T18:00:00Z" }).success).toBe(false);
  });

  it("groups by the IST week: a Sunday night in India is still that week (D9)", () => {
    // Sun 29 Nov, 11:30 pm IST.
    expect(indiaWeekStart(new Date("2026-11-29T18:00:00.000Z"))).toBe("2026-11-23");
    // Mon 30 Nov, 12:30 am IST, while UTC is still Sunday.
    expect(indiaWeekStart(new Date("2026-11-29T19:00:00.000Z"))).toBe("2026-11-30");
  });

  it("lets the queue retry the due job once per try after the first (spec R8, A-D8)", () => {
    expect((publishDueSpec.retry?.limit ?? 0) + 1).toBe(POST_PUBLISH_ATTEMPTS_MAX);
  });

  it("shows the worst destination on the post's line (spec R8)", () => {
    expect(worstDestination(["PUBLISHED", "FAILED"])).toBe("FAILED");
    expect(worstDestination(["PUBLISHED", "READY"])).toBe("READY");
    expect(worstDestination(["QUEUED", "WAITING"])).toBe("WAITING");
    expect(worstDestination([])).toBeNull();
  });
});
