import type { TemplateLanguage } from "@server/campaigns/campaigns.types";
import { demandAlertRenders } from "./demand-alert-messages";
import type { EventFacts, MarketingKind, MarketingSkip } from "./notification.types";

/** What one marketing event says on each channel, worded by the kind's owner when it is sent. */
export interface MarketingMessage {
  whatsApp: { template: { name: string; language: TemplateLanguage }; values: Record<string, string> };
  email: { subject: string; html: string };
}

/** `skip` when the fact is no longer true (demand-alerts R7), null when there is nothing to say: the delivery is skipped with its reason. */
export type MarketingRender = (event: { orgId: string; contactId: string; facts: EventFacts }) => Promise<MarketingMessage | { skip: MarketingSkip } | null>;

/**
 * Each marketing kind's words, in one table so the answer never depends on which modules a job loaded
 * (notifications-core Q10). A kind with no entry is skipped as NO_MESSAGE; demand-alerts adds its kinds here.
 */
const RENDERS: Partial<Record<MarketingKind, MarketingRender>> = { ...demandAlertRenders };

export const marketingMessages = {
  of(kind: MarketingKind): MarketingRender | undefined {
    return RENDERS[kind];
  },
  /** Test seam: answers the restore. */
  use(kind: MarketingKind, render: MarketingRender | undefined): () => void {
    const before = RENDERS[kind];
    RENDERS[kind] = render;
    return () => {
      RENDERS[kind] = before;
    };
  },
};
