import { adminSocialOverview } from "@server/analytics/social.service";
import type { AdminSocialOverview } from "@server/analytics/social.types";

/**
 * The admin's social overview (social-home R5), read live. A failed read costs only this section,
 * never the channel register around it (ux Partial: a source that cannot answer is left out).
 */
export const adminSocialOverviewDAL = {
  async get(): Promise<AdminSocialOverview | null> {
    try {
      return await adminSocialOverview();
    } catch (error) {
      console.error("[Admin channels] social overview read failed:", error);
      return null;
    }
  },
};
