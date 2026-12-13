import { describe, expect, it } from "vitest";
import { DEFAULT_HOURS, nextOpening } from "@server/campaigns/messaging-rules";

// 2026-12-03 is a Thursday; IST is UTC+5:30.
const ist = (hhmm: string, date = "2026-12-03") => new Date(`${date}T${hhmm}:00+05:30`);

describe("nextOpening: when an alert may go (demand-alerts D3, Q7)", () => {
  it("inside the hours is now", () => {
    expect(nextOpening({ ...DEFAULT_HOURS, THU: { open: "09:00", close: "21:00" } }, ist("10:00"))).toEqual(ist("10:00"));
  });
  it("before opening waits for today's opening", () => {
    expect(nextOpening({ ...DEFAULT_HOURS, THU: { open: "09:00", close: "21:00" } }, ist("07:00"))).toEqual(ist("09:00"));
  });
  it("after closing waits for the next open day, skipping a closed one", () => {
    const hours = { ...DEFAULT_HOURS, THU: { open: "09:00", close: "21:00" }, FRI: null, SAT: { open: "10:00", close: "20:00" } };
    expect(nextOpening(hours, ist("23:00"))).toEqual(ist("10:00", "2026-12-05"));
  });
  it("a shop with no hours at all has no opening", () => {
    const closed = Object.fromEntries(Object.keys(DEFAULT_HOURS).map((d) => [d, null])) as unknown as typeof DEFAULT_HOURS;
    expect(nextOpening(closed, ist("10:00"))).toBeNull();
  });
});
