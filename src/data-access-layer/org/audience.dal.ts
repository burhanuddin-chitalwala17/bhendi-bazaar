import { audienceView } from "@server/audience/audience-view.service";
import type { AudienceFiguresDTO, ContactDetailDTO, ContactPageDTO, ContactPageQuery, PhoneContactsDTO } from "@server/audience/audience-view.types";
import { isDomainError } from "@server/shared/domain-error";

export interface AudienceOverview {
  figures: AudienceFiguresDTO;
  phoneContacts: PhoneContactsDTO | null;
  page: ContactPageDTO;
}

/** What the Customers pages read (social-selling/audience unit 1). A failed read is the page's ErrorState. */
export const audienceDAL = {
  async overview(orgId: string, query: ContactPageQuery): Promise<AudienceOverview | null> {
    try {
      const [figures, phoneContacts, page] = await Promise.all([audienceView.figures(orgId), audienceView.phoneContacts(orgId), audienceView.page(orgId, query)]);
      return { figures, phoneContacts, page };
    } catch (error) {
      console.error("[Audience] read failed:", error instanceof Error ? error.name : error);
      return null;
    }
  },

  /** The shop's contact; null when it is not the shop's. */
  async contact(orgId: string, contactId: string, allHistory: boolean): Promise<ContactDetailDTO | null> {
    try {
      return await audienceView.contact(orgId, contactId, allHistory);
    } catch (error) {
      if (isDomainError(error)) return null;
      throw error;
    }
  },
};
