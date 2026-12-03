"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatCount, paiseToDecimal } from "@/lib/format";
import { ORDER_UPDATES_STATE, type OrderUpdatesCardDTO } from "@server/campaigns/campaigns.types";
import { ROUTES } from "@server/shared/routes";
import { NOTIFICATIONS_UI_COPY } from "./notifications-copy";
import { useOrderUpdates } from "./useOrderUpdates";

const COPY = NOTIFICATIONS_UI_COPY.orderUpdates;

/** "Order updates on WhatsApp" (order-updates ux.md): one switch with its price beside it, and this month's sends once on. */
export function OrderUpdatesCard({ orgId, initial }: { orgId: string; initial: OrderUpdatesCardDTO }) {
  const { card, set, pending, failed } = useOrderUpdates(orgId, initial);
  const off = card.state === ORDER_UPDATES_STATE.OFF;
  const connected = card.state !== ORDER_UPDATES_STATE.NOT_CONNECTED;

  return (
    <div className="space-y-3 rounded-card border border-border bg-card p-4">
      <h2 className="text-body font-semibold">{COPY.title}</h2>
      {!connected ? (
        <>
          <p className="text-small text-muted-foreground">{COPY.notConnected}</p>
          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
            <Link href={ROUTES.org.channels(orgId)}>{COPY.connect}</Link>
          </Button>
        </>
      ) : (
        <>
          <p className="text-small text-muted-foreground">{COPY.body(paiseToDecimal(card.pricePaise))}</p>
          {!off && <p className="text-small">{COPY.thisMonth(formatCount(card.sent), paiseToDecimal(card.costPaise))}</p>}
          {card.state === ORDER_UPDATES_STATE.IN_REVIEW && <p className="text-small text-muted-foreground">{COPY.inReview}</p>}
          {card.state === ORDER_UPDATES_STATE.AT_LIMIT && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-small text-warning">{COPY.atLimit}</p>
              <Button asChild variant="outline" size="sm" className="min-h-11">
                <Link href={ROUTES.org.messaging(orgId, { limit: true })}>{COPY.raiseLimit}</Link>
              </Button>
            </div>
          )}
          {failed !== null ? (
            <div className="flex flex-wrap items-center justify-between gap-2" role="alert">
              <p className="text-small text-destructive">{COPY.failed}</p>
              <Button variant="outline" className="min-h-11" onClick={() => set(failed)}>
                {COPY.tryAgain}
              </Button>
            </div>
          ) : (
            <Button variant={off ? "default" : "outline"} className="min-h-11 w-full sm:w-auto" disabled={pending !== null} onClick={() => set(off)}>
              {pending === true ? COPY.turningOn : pending === false ? COPY.turningOff : off ? COPY.turnOn : COPY.turnOff}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
