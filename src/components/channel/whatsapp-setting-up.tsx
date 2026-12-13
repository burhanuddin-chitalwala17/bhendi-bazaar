"use client";

import { Spinner } from "@/components/ui/spinner";

import { WHATSAPP } from "./channel-copy";
import { useWhatsAppSetupPoll } from "./useWhatsAppSetupPoll";

/** The card while setup runs (connect-whatsapp ux.md "Setting up", "Slow"); it redraws itself when done. */
export function WhatsAppSettingUp({ orgId, since }: { orgId: string; since: string | null }) {
  const wait = useWhatsAppSetupPoll(orgId, since);
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-1">
      <p className="flex items-center gap-2">
        <Spinner />
        {WHATSAPP.settingUp}
      </p>
      {wait === "long" && <p className="text-muted-foreground">{WHATSAPP.settingUpLong}</p>}
      {wait === "slow" && <p className="text-muted-foreground">{WHATSAPP.settingUpSlow}</p>}
    </div>
  );
}
