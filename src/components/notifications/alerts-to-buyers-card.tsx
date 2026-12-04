"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ALERTS_STATE, type AlertRowViewDTO, type AlertsCardDTO } from "@server/notifications/notification.types";
import { ROUTES } from "@server/shared/routes";
import { AlertActivitySheet } from "./alert-activity-sheet";
import { NOTIFICATIONS_UI_COPY } from "./notifications-copy";
import { useAlertSwitches } from "./useAlertSwitches";

const COPY = NOTIFICATIONS_UI_COPY.alerts;

/** What a row says under its name (ux.md state matrix): its last 30 days when on, else what a month would cost. */
function RowLine({ orgId, row }: { orgId: string; row: AlertRowViewDTO }) {
  if (row.on) return <p className="text-small text-muted-foreground">{COPY.on(row.sent30, row.orders30)}</p>;
  if (row.audience > 0) return <p className="text-small text-muted-foreground">{COPY.estimate(row.estimatePaise, row.audience, row.alert)}</p>;
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <p className="text-small text-muted-foreground">{COPY.noOneOptedIn}</p>
      <Button asChild variant="link" size="sm" className="px-0">
        <Link href={ROUTES.org.customers(orgId)}>{COPY.growList}</Link>
      </Button>
    </div>
  );
}

/** "Alerts to buyers" (demand-alerts ux.md): four switches, each off until the shop turns it on (R1), with what holds WhatsApp above them. */
export function AlertsToBuyersCard({ orgId, initial }: { orgId: string; initial: AlertsCardDTO }) {
  const { card, toggle, saving } = useAlertSwitches(orgId, initial);
  return (
    <div className="space-y-3 rounded-card border border-border bg-card p-4">
      <h2 className="text-body font-semibold">{COPY.title}</h2>
      {card.state === ALERTS_STATE.NOT_CONNECTED && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-small text-muted-foreground">{COPY.notConnected}</p>
          <Button asChild variant="outline" size="sm" className="min-h-11">
            <Link href={ROUTES.org.channels(orgId)}>{COPY.connect}</Link>
          </Button>
        </div>
      )}
      {card.state === ALERTS_STATE.AT_LIMIT && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-small text-warning">{COPY.atLimit}</p>
          <Button asChild variant="outline" size="sm" className="min-h-11">
            <Link href={ROUTES.org.messaging(orgId, { limit: true })}>{COPY.raiseLimit}</Link>
          </Button>
        </div>
      )}
      <ul className="divide-y divide-border">
        {card.rows.map((row) => (
          <li key={row.alert} className="flex min-h-11 items-center justify-between gap-3 py-2">
            <div className="min-w-0 flex-1">
              <Label htmlFor={`alert-${row.alert}`} className="text-body">
                {COPY.rows[row.alert]}
              </Label>
              <RowLine orgId={orgId} row={row} />
            </div>
            <AlertActivitySheet orgId={orgId} alert={row.alert} />
            <Switch id={`alert-${row.alert}`} checked={row.on} onCheckedChange={(on) => toggle(row.alert, on)} disabled={saving} />
          </li>
        ))}
      </ul>
    </div>
  );
}
