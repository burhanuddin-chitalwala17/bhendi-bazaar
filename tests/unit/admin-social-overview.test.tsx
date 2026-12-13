/**
 * The admin's Social section (social-home ux.md, Admin overview): the shop needing attention is a
 * door to that shop, an empty platform list says so, and trouble is coloured, never a quiet zero.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { AdminSocialOverviewSection } from "@/components/social/admin-social-overview";
import { ADMIN_SOCIAL_COPY } from "@/components/social/social-copy";
import { SOCIAL_PLATFORM } from "@server/channels/channel-connection.types";
import type { AdminSocialOverview, SocialPlatformOverview } from "@server/analytics/social.types";
import { ROUTES } from "@server/shared/routes";

const platform = (over: Partial<SocialPlatformOverview> & Pick<SocialPlatformOverview, "platform">): SocialPlatformOverview => ({
  connected: 0,
  needingAttention: { count: 0, shops: [] },
  onboarding: null,
  eventsFailing: 0,
  sendsFailing: null,
  ...over,
});
const overview = (...platforms: SocialPlatformOverview[]): AdminSocialOverview => ({ platforms, readAt: "2026-12-03T00:00:00.000Z" });

describe("the admin Social overview", () => {
  it("opens a shop whose WhatsApp needs attention (spec A3)", () => {
    render(
      <AdminSocialOverviewSection
        overview={overview(
          platform({ platform: SOCIAL_PLATFORM.INSTAGRAM, connected: 3 }),
          platform({ platform: SOCIAL_PLATFORM.WHATSAPP, connected: 2, needingAttention: { count: 1, shops: [{ orgId: "org-1", name: "Saifee Silks" }] }, sendsFailing: 0 }),
        )}
      />,
    );
    expect(screen.getByRole("link", { name: "Saifee Silks" }).getAttribute("href")).toBe(ROUTES.admin.org("org-1"));
  });

  it("says no shop is connected yet, rather than rows of zeros (ux Empty)", () => {
    render(<AdminSocialOverviewSection overview={overview(platform({ platform: SOCIAL_PLATFORM.INSTAGRAM }), platform({ platform: SOCIAL_PLATFORM.WHATSAPP, sendsFailing: 0 }))} />);
    expect(screen.getByText(ADMIN_SOCIAL_COPY.empty)).toBeTruthy();
    expect(screen.queryByText(ADMIN_SOCIAL_COPY.connected)).toBeNull();
  });

  it("shows failing events red, and leaves out a limit nobody counts (ux Events failing, Q2)", () => {
    render(<AdminSocialOverviewSection overview={overview(platform({ platform: SOCIAL_PLATFORM.WHATSAPP, connected: 1, eventsFailing: 12, sendsFailing: 0 }))} />);
    expect(screen.getByText(ADMIN_SOCIAL_COPY.lastDay(12)).getAttribute("data-tone")).toBe("destructive");
    expect(screen.queryByText(ADMIN_SOCIAL_COPY.onboarding)).toBeNull();
  });

  it("turns Meta's onboarding limit amber when it is nearly used (ux Limit near)", () => {
    render(<AdminSocialOverviewSection overview={overview(platform({ platform: SOCIAL_PLATFORM.WHATSAPP, connected: 1, onboarding: { used: 9, limit: 10 }, sendsFailing: 0 }))} />);
    expect(screen.getByText(ADMIN_SOCIAL_COPY.onboardingUsed(9, 10)).getAttribute("data-tone")).toBe("warning");
  });

  it("names at most the shops it was given and counts the rest", () => {
    render(
      <AdminSocialOverviewSection
        overview={overview(platform({ platform: SOCIAL_PLATFORM.INSTAGRAM, connected: 30, needingAttention: { count: 25, shops: [{ orgId: "a", name: "A" }] } }))}
      />,
    );
    expect(screen.getByText(ADMIN_SOCIAL_COPY.more(24))).toBeTruthy();
  });
});
