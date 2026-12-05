import { PageTabs } from "@/components/shared/page-tabs";
import { ROUTES } from "@server/shared/routes";
import { AUDIENCE_COPY } from "./audience-copy";

/** Customers → Audience · Lists · Campaigns (audience R1, R5, Q23; whatsapp-campaigns R1). */
export function CustomersTabs({ orgId, current }: { orgId: string; current: "audience" | "lists" | "campaigns" }) {
  return (
    <PageTabs
      label={AUDIENCE_COPY.tabsLabel}
      current={current}
      tabs={[
        { key: "audience", label: AUDIENCE_COPY.tabAudience, href: ROUTES.org.customers(orgId) },
        { key: "lists", label: AUDIENCE_COPY.tabLists, href: ROUTES.org.customerLists(orgId) },
        { key: "campaigns", label: AUDIENCE_COPY.tabCampaigns, href: ROUTES.org.customerCampaigns(orgId) },
      ]}
    />
  );
}
