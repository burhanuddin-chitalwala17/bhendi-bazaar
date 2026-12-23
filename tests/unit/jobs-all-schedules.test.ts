/**
 * Every schedule the worker registers fits the budget (worker-foundation R8): the worker's own job files, imported as it imports
 * them, register five schedules, and `JOBS_MAX_SCHEDULES` and the idle estimate carry all five (voice-input U2 added the fifth).
 */
import { describe, expect, it } from "vitest";
import { JOBS_MAX_SCHEDULES } from "@server/shared/jobs/jobs.config";
import { registeredSchedules } from "@server/shared/jobs/jobs.schedule";

describe("the worker's schedules", () => {
  it("the purge of the private store is the fifth, and the budget allows exactly the five registered", async () => {
    await import("@server/catalog/media.jobs");
    await import("@server/payments/payment.jobs");
    await import("@server/channels/channels.jobs");
    await import("@server/checkout/fulfilment.jobs");
    await import("@server/content/voice/voice.jobs");
    const types = registeredSchedules().map((s) => s.definition.type);
    expect(types).toContain("content.private-media-purge");
    expect(types).toHaveLength(5);
    expect(JOBS_MAX_SCHEDULES).toBe(types.length);
  });
});
