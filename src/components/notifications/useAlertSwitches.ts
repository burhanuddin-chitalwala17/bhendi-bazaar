"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useMutation } from "@/hooks/core/useMutation";
import type { AlertRowDTO, BuyerAlert } from "@server/campaigns/campaigns.types";
import { notificationsApiClient } from "./notificationsApiClient";
import { NOTIFICATIONS_UI_COPY } from "./notifications-copy";

const COPY = NOTIFICATIONS_UI_COPY.alerts;

/** The four "Alerts to buyers" switches (demand-alerts ux journey 1): saved as switched; a failed save puts it back. */
export function useAlertSwitches(orgId: string, initial: AlertRowDTO[]) {
  const [rows, setRows] = useState(initial);
  const save = useMutation((input: { alert: BuyerAlert; on: boolean }) => notificationsApiClient.saveAlert(orgId, input), { onSuccess: setRows });
  const toggle = (alert: BuyerAlert, on: boolean) => {
    const before = rows;
    setRows(rows.map((r) => (r.alert === alert ? { ...r, on } : r)));
    save
      .mutate({ alert, on })
      .then(() => toast.success(on ? COPY.turnedOn(COPY.rows[alert]) : COPY.turnedOff(COPY.rows[alert])))
      .catch(() => setRows(before));
  };
  return { rows, toggle, saving: save.isLoading };
}
