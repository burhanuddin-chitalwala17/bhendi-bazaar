import type { ContactImportDTO } from "@server/audience/contact-import.types";
import { contactImportService } from "@server/audience/contact-import.service";
import { audienceView } from "@server/audience/audience-view.service";
import type { AudienceFiguresDTO, ContactDetailDTO, ContactPageDTO, ContactPageQuery, PhoneContactsDTO } from "@server/audience/audience-view.types";
import { contactListService } from "@server/audience/contact-list.service";
import { firstOfferService } from "@server/audience/first-offer.service";
import type { FirstOfferDTO } from "@server/audience/first-offer.types";
import type { ContactListDTO } from "@server/audience/contact-list.types";
import { categoryService } from "@server/catalog/category.service";
import { isDomainError } from "@server/shared/domain-error";

export interface AudienceOverview {
  figures: AudienceFiguresDTO;
  phoneContacts: PhoneContactsDTO | null;
  page: ContactPageDTO;
  pickedLists: { id: string; name: string }[];
  firstOffer: FirstOfferDTO;
}

/** What the Customers pages read (social-selling/audience unit 1). A failed read is the page's ErrorState. */
export const audienceDAL = {
  async overview(orgId: string, query: ContactPageQuery): Promise<AudienceOverview | null> {
    try {
      const [figures, phoneContacts, page, picked, firstOffer] = await Promise.all([
        audienceView.figures(orgId),
        audienceView.phoneContacts(orgId),
        audienceView.page(orgId, query),
        contactListService.pickedLists(orgId),
        firstOfferService.view(orgId),
      ]);
      return { figures, phoneContacts, page, pickedLists: picked, firstOffer };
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

  /** The Lists tab (audience R5); null when the read failed. */
  async lists(orgId: string): Promise<{ lists: ContactListDTO[]; categories: { id: string; name: string }[]; files: ContactImportDTO[] } | null> {
    try {
      const [lists, categories, files] = await Promise.all([contactListService.lists(orgId), categoryService.listForPicker(), contactImportService.forOrg(orgId)]);
      return { lists, categories, files };
    } catch (error) {
      console.error("[Audience] lists read failed:", error instanceof Error ? error.name : error);
      return null;
    }
  },
};
