import { DomainError } from "@server/shared/domain-error";

import { isMarketplaceChannel } from "./channel-connection.types";
import { listingCreateService } from "./listing-create.service";
import { listingPublishService } from "./listing-publish.service";

/** What one channel came to when its listing was started (the job logs it; the listing's own state is the record). */
export interface StartListingOutcome {
  channel: string;
  state: "sent" | "nothing_to_send" | "already" | "refused" | "unknown" | "failed";
  reason?: string;
}

/** Each ticked marketplace started on its own, so one failing never blocks the next; a non-decision fault is rethrown last so the queue retries (sale-preview D3, H2, H6). */
export const startListingsService = {
  async run(orgId: string, productId: string, channels: readonly string[]): Promise<StartListingOutcome[]> {
    const outcomes: StartListingOutcome[] = [];
    let fault: unknown = null;
    for (const channel of new Set(channels)) {
      if (!isMarketplaceChannel(channel)) {
        outcomes.push({ channel, state: "unknown" });
        continue;
      }
      try {
        const started = await listingCreateService.startForSale(orgId, productId, channel);
        if (started.state === "refused") outcomes.push({ channel, state: "refused", reason: started.reason });
        else if (started.state === "already") outcomes.push({ channel, state: "already" });
        else outcomes.push({ channel, state: (await listingPublishService.publishProducts(orgId, channel, [productId])).sent.length > 0 ? "sent" : "nothing_to_send" });
      } catch (error) {
        console.error(`[channels] listing not started on ${channel} for ${productId}: ${error instanceof Error ? error.name : "error"}`);
        outcomes.push({ channel, state: "failed" });
        if (!(error instanceof DomainError)) fault ??= error;
      }
    }
    if (fault) throw fault;
    return outcomes;
  },
};
