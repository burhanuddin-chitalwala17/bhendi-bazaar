/**
 * The Posts page's and the composer's pure rules (social-selling/post-composer unit 4; ux.md state matrices, spec A1,
 * A3, A5, R2, R4, R7, R8, Q13, Q22).
 */
import { igFieldsOf } from "@/components/social/instagram-fold";
import { describe, expect, it } from "vitest";

import {
  captionCounter,
  destinationBadge,
  destinationLine,
  failedLine,
  firstPlaces,
  isEditable,
  republishableFrom,
  fromMinute,
  indiaMinute,
  releasableIds,
  savedAgo,
  shapeLine,
  timeProblem,
  waitingPlatforms,
  whenChips,
  whenWords,
} from "@/components/social/post-view";
import { composerProblems } from "@/components/social/usePostSchedule";
import type { PostDestinationDTO, PostMediaDTO } from "@server/social/post.types";

const destination = (over: Partial<PostDestinationDTO>): PostDestinationDTO => ({
  id: "d1",
  kind: "IG_FEED",
  state: "QUEUED",
  permalink: null,
  errorCode: null,
  errorText: null,
  attempts: 0,
  publishedAt: null,
  ...over,
});
const image = (id: string): PostMediaDTO => ({ id, kind: "IMAGE", src: `https://media.test/${id}`, missing: false, aiMade: false });
const NOON_IST = new Date("2026-11-28T06:30:00.000Z");
const connectedNone = { IG_FEED: false, IG_STORY: false, WA_STATUS: true };
const connectedAll = { IG_FEED: true, IG_STORY: true, WA_STATUS: true };

describe("time, in India's minute (Q5)", () => {
  it("names the IST minute the routes take and reads it back", () => {
    expect(indiaMinute(NOON_IST)).toBe("2026-11-28T12:00");
    expect(fromMinute("2026-11-28T18:00").toISOString()).toBe("2026-11-28T12:30:00.000Z");
  });

  it("says a picked time in words: \"Fri 28 Nov, 6:00 pm\"", () => {
    expect(whenWords(fromMinute("2026-11-28T18:00"))).toBe("Sat 28 Nov, 6:00 pm");
  });

  it("offers Now, Today 6 pm while it is ahead, and Tomorrow 10 am (ux.md When)", () => {
    expect(whenChips(NOON_IST).map((c) => [c.label, c.at])).toEqual([
      ["Now", null],
      ["Today 6 pm", "2026-11-28T18:00"],
      ["Tomorrow 10 am", "2026-11-29T10:00"],
    ]);
    const evening = new Date("2026-11-28T13:00:00.000Z");
    expect(whenChips(evening, false).map((c) => c.label)).toEqual(["Tomorrow 10 am"]);
  });

  it("refuses a time in the past or past 60 days, as schedule does", () => {
    expect(timeProblem("2026-11-28T11:00", NOON_IST)).toBe("Pick a time in the future.");
    expect(timeProblem("2027-02-01T10:00", NOON_IST)).toBe("You can schedule up to 60 days ahead.");
    expect(timeProblem("2026-11-28T18:00", NOON_IST)).toBeNull();
  });
});

describe("the composer (spec R2, R4; ux.md Refused)", () => {
  it("names the shape and never asks for it", () => {
    expect(shapeLine([image("a")])).toBe("Post");
    expect(shapeLine([image("a"), image("b")])).toBe("Carousel · 2");
    expect(shapeLine([{ id: "v", kind: "VIDEO", src: null, missing: false, aiMade: false }])).toBe("Reel");
    expect(shapeLine([image("a"), { id: "v", kind: "VIDEO", src: null, missing: false, aiMade: false }])).toBe(
      "A carousel takes pictures only. Remove the video or pick it alone for a reel.",
    );
  });

  it("shows the counter only from 80% of a limit", () => {
    expect(captionCounter("short #one")).toBeNull();
    expect(captionCounter("x".repeat(1_800))).toBe("1,800 / 2,200 · 0 / 30 #");
  });

  it("explains every refusal by field before the tap reaches the server (spec A1)", () => {
    const empty = { caption: "", media: [], products: [], destinations: [], instagram: igFieldsOf(null) };
    expect(composerProblems(empty, undefined, NOON_IST)).toEqual({
      mediaIds: "Pick at least one picture.",
      destinations: "Pick where to post.",
      at: "Pick a time.",
    });
    const ready = { caption: "New arrivals #eid", media: [image("a"), image("b")], products: [{ id: "p", name: "Kurta" }], destinations: ["IG_FEED" as const, "WA_STATUS" as const], instagram: igFieldsOf(null) };
    expect(composerProblems(ready, "2026-11-28T18:00", NOON_IST)).toEqual({});
    expect(composerProblems({ ...ready, caption: "#a ".repeat(31) }, null, NOON_IST)).toEqual({ caption: "Up to 30 hashtags." });
    // A story shows no caption, so its caption is held to no limit.
    expect(composerProblems({ ...ready, caption: "x".repeat(3_000), destinations: ["IG_STORY"] }, null, NOON_IST)).toEqual({});
    expect(composerProblems({ ...ready, media: [{ ...image("a"), missing: true }] }, null, NOON_IST)).toEqual({
      mediaIds: "This picture was deleted from your library. Pick another.",
    });
  });

  it("first ticks the last post's places, else Instagram post and Status, never a story", () => {
    expect(firstPlaces([])).toEqual(["IG_FEED", "WA_STATUS"]);
    expect(firstPlaces(["IG_STORY"])).toEqual(["IG_STORY"]);
  });

  it("says when the draft was saved", () => {
    expect(savedAgo("2026-11-28T06:29:40.000Z", NOON_IST)).toBe("Draft saved · just now");
    expect(savedAgo("2026-11-28T06:26:00.000Z", NOON_IST)).toBe("Draft saved · 4 min ago");
  });
});

describe("a place's badge, line and action (spec R8; ux.md post detail)", () => {
  it("reads Waiting for its platform, kept time and all (Q13)", () => {
    const d = destination({ state: "WAITING" });
    expect(destinationBadge(d).label).toBe("Waiting for Instagram");
    expect(destinationLine(d, { scheduledAt: "2026-11-28T12:30:00.000Z", now: NOON_IST })).toBe(
      "Goes out once you connect Instagram. (was set for Sat 28 Nov, 6:00 pm)",
    );
  });

  it("shows a failure's reason, and a retry as Publishing with its count (spec A3)", () => {
    const failed = destination({ state: "FAILED", errorText: "Instagram refused this picture's size." });
    expect(destinationBadge(failed)).toMatchObject({ label: "Failed", tone: "destructive" });
    expect(destinationLine(failed, { scheduledAt: null, now: NOON_IST })).toBe("Instagram refused this picture's size.");
    const retrying = destination({ state: "QUEUED", attempts: 2 });
    expect(destinationLine(retrying, { scheduledAt: null, now: NOON_IST })).toBe("Instagram didn't answer. Trying again soon (2 of 3).");
  });

  it("says a held price and a late post in the shop's words (D6, Q21)", () => {
    expect(destinationBadge(destination({ state: "HELD_PRICE" })).label).toBe("Check price");
    expect(destinationLine(destination({ state: "LATE" }), { scheduledAt: "2026-11-28T12:30:00.000Z", now: NOON_IST })).toBe(
      "Was due Sat 28 Nov, 6:00 pm. We couldn't post it on time, so it waits for you.",
    );
  });

  it("names who cancelled (Q18)", () => {
    expect(destinationLine(destination({ state: "CANCELLED" }), { scheduledAt: null, now: NOON_IST, cancelledBy: "Farida", cancelledOn: "2026-11-27T06:00:00.000Z" })).toBe(
      "Cancelled by Farida · 27 Nov",
    );
  });

  it("counts a mixed result on the row: \"1 of 2 failed\"", () => {
    expect(failedLine(1, 2)).toBe("1 of 2 failed");
    expect(failedLine(1, 1)).toBeNull();
  });
});

describe("the Saved tab releases only what can go (spec A5, Q13, Q20)", () => {
  const row = [destination({ id: "w", state: "WAITING" }), destination({ id: "s", kind: "WA_STATUS", state: "LATE" }), destination({ id: "h", state: "HELD_PRICE" })];

  it("offers nothing on a place still not connected, and never a held price (that is Check price)", () => {
    expect(releasableIds(row, connectedNone)).toEqual(["s"]);
    expect(releasableIds(row, connectedAll)).toEqual(["w", "s"]);
  });

  it("names the platforms still waited on, once each", () => {
    expect(waitingPlatforms(["IG_FEED", "IG_STORY", "WA_STATUS"], connectedNone)).toEqual(["Instagram"]);
  });
});

describe("what the detail offers (spec A4, R10, Q22)", () => {
  it("edits and cancels a scheduled or saved post only while every place is untried", () => {
    expect(isEditable({ state: "SCHEDULED" }, [destination({ state: "QUEUED" }), destination({ state: "WAITING" })])).toBe(true);
    expect(isEditable({ state: "SAVED" }, [destination({ state: "LATE" })])).toBe(true);
    expect(isEditable({ state: "SCHEDULED" }, [destination({ state: "QUEUED", attempts: 1 })])).toBe(false);
    expect(isEditable({ state: "DONE" }, [destination({ state: "PUBLISHED" })])).toBe(false);
    expect(isEditable({ state: "CANCELLED" }, [destination({ state: "CANCELLED" })])).toBe(false);
  });

  it("offers a failed place's Publish now only where the release route takes it", () => {
    expect(["DONE", "SAVED", "PUBLISHING", "SCHEDULED"].map((s) => republishableFrom(s as "DONE"))).toEqual([true, true, false, false]);
  });
});
