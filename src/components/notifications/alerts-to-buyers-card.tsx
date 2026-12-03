"use client";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatCount } from "@/lib/format";
import type { AlertRowDTO } from "@server/campaigns/campaigns.types";
import { NOTIFICATIONS_UI_COPY } from "./notifications-copy";
import { useAlertSwitches } from "./useAlertSwitches";

const COPY = NOTIFICATIONS_UI_COPY.alerts;

/** "Alerts to buyers" (demand-alerts ux.md): four switches, each off until the shop turns it on (R1). */
export function AlertsToBuyersCard({ orgId, initial }: { orgId: string; initial: AlertRowDTO[] }) {
  const { rows, toggle, saving } = useAlertSwitches(orgId, initial);
  return (
    <div className="space-y-3 rounded-card border border-border bg-card p-4">
      <h2 className="text-body font-semibold">{COPY.title}</h2>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.alert} className="flex min-h-11 items-center justify-between gap-3 py-2">
            <div>
              <Label htmlFor={`alert-${row.alert}`} className="text-body">
                {COPY.rows[row.alert]}
              </Label>
              <p className="text-small text-muted-foreground">{row.on ? COPY.on(formatCount(row.sent30)) : COPY.off}</p>
            </div>
            <Switch id={`alert-${row.alert}`} checked={row.on} onCheckedChange={(on) => toggle(row.alert, on)} disabled={saving} />
          </li>
        ))}
      </ul>
    </div>
  );
}
