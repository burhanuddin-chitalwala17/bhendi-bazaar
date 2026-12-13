import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { CampaignEditorPage } from "../campaign-editor-page";

export const metadata = { title: ORG_PAGE_TITLES.customers, robots: { index: false, follow: false } };

/** New campaign (whatsapp-campaigns ux.md journey 1). */
export default async function NewCampaignPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  return <CampaignEditorPage orgId={orgId} help="customers" />;
}
