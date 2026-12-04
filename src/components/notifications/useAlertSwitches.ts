"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useMutation } from "@/hooks/core/useMutation";
import type { BuyerAlert } from "@server/campaigns/campaigns.types";
import type { AlertsCardDTO } from "@server/notifications/notification.types";
import { notificationsApiClient } from "./notificationsApiClient";
import { NOTIFICATIONS_UI_COPY } from "./notifications-copy";

const COPY = NOTIFICATIONS_UI_COPY.alerts;

/** The four "Alerts to buyers" switches (demand-alerts ux journey 1): saved as switched; a failed save puts it back. */
export function useAlertSwitches(orgId: string, initial: AlertsCardDTO) {
  const [card, setCard] = useState(initial);
  const save = useMutation((input: { alert: BuyerAlert; on: boolean }) => notificationsApiClient.saveAlert(orgId, input), { onSuccess: setCard });
  const toggle = (alert: BuyerAlert, on: boolean) => {
    const before = card;
    setCard({ ...card, rows: card.rows.map((r) => (r.alert === alert ? { ...r, on } : r)) });
    save
      .mutate({ alert, on })
      .then(() => toast.success(on ? COPY.turnedOn(COPY.rows[alert]) : COPY.turnedOff(COPY.rows[alert])))
      .catch(() => setCard(before));
  };
  return { card, toggle, saving: save.isLoading };
}
