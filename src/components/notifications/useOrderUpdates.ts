"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useMutation } from "@/hooks/core/useMutation";
import { ORDER_UPDATES_STATE, type OrderUpdatesCardDTO } from "@server/campaigns/campaigns.types";
import { notificationsApiClient } from "./notificationsApiClient";
import { NOTIFICATIONS_UI_COPY } from "./notifications-copy";

/** The Order updates switch (order-updates ux journey 1): the card follows the server's answer; a failed save says so. */
export function useOrderUpdates(orgId: string, initial: OrderUpdatesCardDTO) {
  const [card, setCard] = useState(initial);
  const [pending, setPending] = useState<boolean | null>(null);
  const [failed, setFailed] = useState<boolean | null>(null);
  const save = useMutation((on: boolean) => notificationsApiClient.saveOrderUpdates(orgId, { on }), {
    onSuccess: (next) => {
      setCard(next);
      toast.success(next.state === ORDER_UPDATES_STATE.OFF ? NOTIFICATIONS_UI_COPY.orderUpdates.off : NOTIFICATIONS_UI_COPY.orderUpdates.on);
    },
  });
  const set = (on: boolean) => {
    setPending(on);
    setFailed(null);
    save
      .mutate(on)
      .catch(() => setFailed(on))
      .finally(() => setPending(null));
  };
  return { card, set, pending, failed };
}
