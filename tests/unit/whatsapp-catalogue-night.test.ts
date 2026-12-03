import { describe, expect, it } from "vitest";
import { untilNightSlot } from "@server/channels/whatsapp-catalogue/catalogue-sync.service";

describe("the nightly pass's slot (whatsapp-catalogue D5)", () => {
  const at = (now: Date, id: string) => new Date(now.getTime() + untilNightSlot(id, now) * 1_000);
  const minutes = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes();

  it("falls in the night, 01:00 to 05:00 in India, within a day, whatever the hour now", () => {
    for (const hour of [0, 6, 12, 19, 20, 23]) {
      const now = new Date(Date.UTC(2026, 11, 4, hour, 15));
      for (const id of ["a", "b", "conn-1", "conn-2"]) {
        const slot = at(now, id);
        expect(slot.getTime()).toBeGreaterThan(now.getTime());
        expect(slot.getTime() - now.getTime()).toBeLessThanOrEqual(86_400_000);
        expect(minutes(slot)).toBeGreaterThanOrEqual(19 * 60 + 30);
        expect(minutes(slot)).toBeLessThan(23 * 60 + 30);
      }
    }
  });

  it("spreads numbers across the night and keeps each at its own minute", () => {
    const now = new Date(Date.UTC(2026, 11, 4, 6));
    const slots = new Set(Array.from({ length: 20 }, (_, i) => minutes(at(now, `conn-${i}`))));
    expect(slots.size).toBeGreaterThan(10);
    expect(minutes(at(now, "conn-1"))).toBe(minutes(at(new Date(Date.UTC(2026, 11, 5, 6)), "conn-1")));
  });
});
