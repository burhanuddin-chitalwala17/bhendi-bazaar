/** A failed social read costs only its section, never the admin channels page (social-home ux Partial). */
import { describe, expect, it, vi } from "vitest";

vi.mock("@server/analytics/social.service", () => ({ adminSocialOverview: vi.fn(async () => { throw new Error("db down"); }) }));

describe("the admin social overview read", () => {
  it("answers nothing when the read fails, so the page renders without the section", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { adminSocialOverviewDAL } = await import("@/data-access-layer/admin/social-overview.dal");
    await expect(adminSocialOverviewDAL.get()).resolves.toBeNull();
  });
});
