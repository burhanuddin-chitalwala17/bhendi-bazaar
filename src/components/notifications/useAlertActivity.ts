"use client";

import { useAsyncData } from "@/hooks/core/useAsyncData";
import type { BuyerAlert } from "@server/campaigns/campaigns.types";
import { notificationsApiClient } from "./notificationsApiClient";

/** One row's activity, read each time its sheet opens (demand-alerts ux journey 2). */
export function useAlertActivity(orgId: string, alert: BuyerAlert, open: boolean) {
  return useAsyncData((signal) => notificationsApiClient.alertActivity(orgId, alert, signal), { enabled: open, refetchDependencies: [orgId, alert, open] });
}
