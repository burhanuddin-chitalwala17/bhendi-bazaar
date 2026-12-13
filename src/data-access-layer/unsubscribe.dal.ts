import { unsubscribeService, type UnsubscribeView } from "@server/notifications/unsubscribe.service";

/** The public unsubscribe pages (notification-hub/hub-marketing D3). Opening the page is the stop. */
export const unsubscribeDAL = {
  async stop(token: string): Promise<UnsubscribeView | null> {
    return unsubscribeService.stop(token, "page");
  },
  async undone(token: string) {
    return unsubscribeService.undone(token);
  },
};
