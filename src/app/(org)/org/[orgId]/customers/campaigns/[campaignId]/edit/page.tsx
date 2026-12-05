import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { CampaignEditorPage } from "../../campaign-editor-page";

export const metadata = { title: ORG_PAGE_TITLES.customers, robots: { index: false, follow: false } };

/** A draft or scheduled campaign, edited until it starts (whatsapp-campaigns Q13). */
export default async function EditCampaignPage({ params }: { params: Promise<{ orgId: string; campaignId: string }> }) {
  const { orgId, campaignId } = await params;
  return <CampaignEditorPage orgId={orgId} campaignId={campaignId} help="customers" />;
}
