import { describe, expect, it } from "vitest";

import { PHONE_CONTACTS, phoneContactsLine } from "@server/audience/audience-view.types";

const now = new Date("2026-12-03T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
const coexistence = (syncStartedAt: Date | null, settingUp = false) => ({ coexistence: true, settingUp, syncStartedAt });

describe("the phone's contacts line (audience R7, Q22)", () => {
  it("says nothing without a WhatsApp Business app number", () => {
    expect(phoneContactsLine(null, 0, now)).toBeNull();
    expect(phoneContactsLine({ coexistence: false, settingUp: false, syncStartedAt: null }, 0, now)).toBeNull();
  });

  it("says they are still arriving for a day after the sync started, or while setup has yet to start it", () => {
    expect(phoneContactsLine(coexistence(hoursAgo(2)), 40, now)).toEqual({ state: PHONE_CONTACTS.ARRIVING, count: 40 });
    expect(phoneContactsLine(coexistence(null, true), 0, now)).toEqual({ state: PHONE_CONTACTS.ARRIVING, count: 0 });
  });

  it("says how many arrived once the day is over", () => {
    expect(phoneContactsLine(coexistence(hoursAgo(25)), 312, now)).toEqual({ state: PHONE_CONTACTS.ARRIVED, count: 312 });
  });

  it("says they weren't shared when none came, or the sync never started on a connected number", () => {
    expect(phoneContactsLine(coexistence(hoursAgo(25)), 0, now)).toEqual({ state: PHONE_CONTACTS.NOT_SHARED, count: 0 });
    expect(phoneContactsLine(coexistence(null), 0, now)).toEqual({ state: PHONE_CONTACTS.NOT_SHARED, count: 0 });
  });
});
