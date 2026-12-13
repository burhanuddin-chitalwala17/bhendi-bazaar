import { orgProfileRepository } from "@server/catalog/org-profile.repository";
import { recordAdminAction } from "@server/shared/audit/audit.service";

/** The shop's switch for the store page's "Get offers on WhatsApp", shown once WhatsApp is connected too (audience Q40). */
export const offersButtonService = {
  async isOn(orgId: string): Promise<boolean> {
    return await orgProfileRepository.findOffersButton(orgId);
  },

  /** An absolute set, so a stale screen cannot lose another member's change; audited after it (ADR-0021). */
  async set(orgId: string, actorId: string, on: boolean): Promise<boolean> {
    await orgProfileRepository.setOffersButton(orgId, on);
    await recordAdminAction({ adminId: actorId, action: "STORE_OFFERS_BUTTON_SET", resource: "OrgProfile", resourceId: orgId, metadata: { on } });
    return on;
  },
};
