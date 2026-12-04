import { contactListService } from "@server/audience/contact-list.service";
import type { ContactListDTO } from "@server/audience/contact-list.types";
import { campaignService } from "@server/campaigns/campaign.service";
import type { CampaignDTO, CampaignProductDTO, CampaignReportDTO } from "@server/campaigns/campaign.types";
import { TEMPLATE_STATUS, type TemplateDTO } from "@server/campaigns/campaigns.types";
import { whatsAppTemplateService } from "@server/campaigns/whatsapp-template.service";
import { adminOrgService } from "@server/catalog/org.service";
import { NotFoundError } from "@server/shared/domain-error";

export interface CampaignEditorData {
  campaign: CampaignDTO | null;
  templates: TemplateDTO[];
  lists: ContactListDTO[];
  /** What the Products section offers: the newest in the shop's WhatsApp catalogue (whatsapp-campaigns Q23). */
  products: CampaignProductDTO[];
}

export interface CampaignReportData {
  campaign: CampaignDTO;
  report: CampaignReportDTO;
  /** Members' first names by user id, for "Stopped by Farida" (R7). */
  names: Record<string, string>;
}

const failed = (what: string, error: unknown) => {
  console.error(`[Campaigns] ${what} read failed:`, error instanceof Error ? error.name : error);
  return null;
};

/** What the Campaigns pages read (social-selling/whatsapp-campaigns unit 3). Null is the page's ErrorState. */
export const campaignsDAL = {
  async list(orgId: string): Promise<CampaignDTO[] | null> {
    try {
      return await campaignService.list(orgId);
    } catch (error) {
      return failed("list", error);
    }
  },

  /** The editor's choices: approved messages and the shop's lists; `undefined` when the campaign is not the shop's. */
  async editor(orgId: string, id?: string): Promise<CampaignEditorData | null | undefined> {
    try {
      const campaign = id ? await campaignService.get(orgId, id) : null;
      const [templates, lists, products] = await Promise.all([
        whatsAppTemplateService.list(orgId),
        contactListService.lists(orgId),
        campaignService.productChoices(orgId, campaign?.productIds ?? []),
      ]);
      return { campaign, templates: templates.filter((t) => t.status === TEMPLATE_STATUS.APPROVED && !t.archived), lists, products };
    } catch (error) {
      if (error instanceof NotFoundError) return undefined;
      return failed("editor", error);
    }
  },

  async report(orgId: string, id: string): Promise<CampaignReportData | null | undefined> {
    try {
      const [campaign, report, names] = await Promise.all([campaignService.get(orgId, id), campaignService.report(orgId, id), adminOrgService.memberFirstNames(orgId)]);
      return { campaign, report, names };
    } catch (error) {
      if (error instanceof NotFoundError) return undefined;
      return failed("report", error);
    }
  },
};
