"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Skeleton } from "@/components/ui/skeleton";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { formatDateTime } from "@/lib/format";
import type { BuyerAlert } from "@server/campaigns/campaigns.types";
import { ALERT_OUTCOME, type AlertActivityItemDTO } from "@server/notifications/notification.types";
import { NOTIFICATIONS_UI_COPY } from "./notifications-copy";
import { useAlertActivity } from "./useAlertActivity";

const COPY = NOTIFICATIONS_UI_COPY.alerts;

function outcomeOf(item: AlertActivityItemDTO): string {
  switch (item.outcome) {
    case ALERT_OUTCOME.SENT:
      return COPY.activity.sent;
    case ALERT_OUTCOME.WAITING:
      return COPY.activity.waiting;
    case ALERT_OUTCOME.FAILED:
      return COPY.activity.failedOne;
    case ALERT_OUTCOME.SKIPPED:
      return COPY.activity.skipped(item.reason ? COPY.skip[item.reason] ?? COPY.skipOther : COPY.skipOther);
  }
}

/** A row's activity (ux.md "Alert activity", journey 2): each alert sent or skipped with why, and its orders. */
export function AlertActivitySheet({ orgId, alert }: { orgId: string; alert: BuyerAlert }) {
  const [open, setOpen] = useState(false);
  const { data, loading, error } = useAlertActivity(orgId, alert, open);
  const title = COPY.open(COPY.rows[alert]);
  return (
    <HandoffSheet
      open={open}
      onOpenChange={setOpen}
      wide={HANDOFF_WIDE.SIDE}
      title={title}
      closeLabel={COPY.activity.close}
      trigger={
        <Button variant="ghost" shape="icon" size="lg" aria-label={title}>
          <Icon name="info" size="md" />
        </Button>
      }
    >
      {loading && !data ? (
        <div className="space-y-2" role="status" aria-label={COPY.activity.loading}>
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : error && !data ? (
        <p className="text-small text-muted-foreground">{COPY.activity.failed}</p>
      ) : !data || data.length === 0 ? (
        <p className="text-small text-muted-foreground">{COPY.activity.empty}</p>
      ) : (
        <ul className="max-h-96 divide-y divide-border overflow-y-auto">
          {data.map((item) => (
            <li key={item.id} className="space-y-0.5 py-2">
              <p className="text-small font-medium">{item.product ?? COPY.activity.cart}</p>
              <p className="text-caption text-muted-foreground">{COPY.activity.line(formatDateTime(item.at), outcomeOf(item))}</p>
              {item.orders.length > 0 && <p className="text-caption">{COPY.activity.orders(item.orders)}</p>}
            </li>
          ))}
        </ul>
      )}
    </HandoffSheet>
  );
}
