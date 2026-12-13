"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ActionBar } from "@/components/shared/action-bar";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { useMutation } from "@/hooks/core/useMutation";
import { ROUTES } from "@server/shared/routes";

import { channelsApiClient } from "./channelsApiClient";
import { ROW } from "./listing-copy";
import { WHATSAPP_SETTLE } from "./settle-copy";

/**
 * The WhatsApp settle's Done bar and sheet (whatsapp-catalogue-import ux.md "Partial", "Refused", Done sheet):
 * nothing reaches WhatsApp until Update WhatsApp, which hands the catalogue over once (D4, Q2).
 */
export function WhatsAppDone({ orgId, counts }: { orgId: string; counts: { linked: number; notLinked: number; leftOff: number } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const total = counts.linked + counts.notLinked + counts.leftOff;
  const handOver = useMutation(() => channelsApiClient.settleWhatsAppDone(orgId), {
    showToast: false,
    onSuccess: () => {
      setOpen(false);
      toast(WHATSAPP_SETTLE.handedOver);
      router.push(ROUTES.org.channels(orgId));
    },
    onError: (error) => toast.error(error.message || ROW.failed),
  });
  const update = () => void handOver.mutate().catch(() => undefined);

  return (
    <>
      <ActionBar status={WHATSAPP_SETTLE.settled(total - counts.notLinked, total)}>
        <Button className="min-h-10" onClick={() => setOpen(true)}>
          {WHATSAPP_SETTLE.done}
        </Button>
      </ActionBar>
      <FormDialog open={open} onOpenChange={setOpen} title={WHATSAPP_SETTLE.sheetTitle}>
        <div className="space-y-3 text-sm">
          {counts.notLinked > 0 && <p className="rounded-card bg-warning/10 p-3">{WHATSAPP_SETTLE.notSettled(counts.notLinked)}</p>}
          <p>{WHATSAPP_SETTLE.sheetBody(counts.linked, counts.leftOff)}</p>
          <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
            <Button variant="outline" className="min-h-10" onClick={() => setOpen(false)} disabled={handOver.isLoading}>
              {counts.notLinked > 0 ? WHATSAPP_SETTLE.settleThem : WHATSAPP_SETTLE.notYet}
            </Button>
            <Button className="min-h-10" onClick={update} pending={handOver.isLoading}>
              {handOver.isLoading ? WHATSAPP_SETTLE.updating : counts.notLinked > 0 ? WHATSAPP_SETTLE.doneAnyway : WHATSAPP_SETTLE.update}
            </Button>
          </div>
        </div>
      </FormDialog>
    </>
  );
}
