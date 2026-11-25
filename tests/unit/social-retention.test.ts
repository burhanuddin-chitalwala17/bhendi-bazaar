import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@server/shared/prisma", () => ({ prisma: {} }));

import { metaUpkeepService } from "@server/channels/meta-upkeep.service";
import { registerRetainer, resetRetainers } from "@server/shared/social-events/retention";

describe("the daily social.retention pass runs every registered retainer (social-selling D15)", () => {
  afterEach(() => resetRetainers());

  it("runs each with the same now, and answers what each deleted (consent-core D6)", async () => {
    const now = new Date("2030-01-01T00:00:00Z");
    const run = vi.fn(async () => 3);
    registerRetainer({ name: "a", run });
    registerRetainer({ name: "b", run: async () => 0 });
    expect(await metaUpkeepService.retainers(now)).toEqual({ a: 3, b: 0 });
    expect(run).toHaveBeenCalledWith(now);
  });

  it("runs the rest when one fails, then throws so the queue retries", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const after = vi.fn(async () => 1);
    registerRetainer({ name: "broken", run: async () => Promise.reject(new Error("db down")) });
    registerRetainer({ name: "after", run: after });
    await expect(metaUpkeepService.retainers()).rejects.toThrow(/1 retention/);
    expect(after).toHaveBeenCalled();
    error.mockRestore();
  });

  it("refuses the same retainer twice", () => {
    registerRetainer({ name: "a", run: async () => 0 });
    expect(() => registerRetainer({ name: "a", run: async () => 0 })).toThrow(/twice/);
  });
});
