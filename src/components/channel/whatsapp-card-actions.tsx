"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { LockedAction } from "@/components/subscriptions/locked-action";
import { FEATURE } from "@/components/subscriptions/features";
import { useMutation } from "@/hooks/core/useMutation";
import { CARD_STATE, NUMBER_QUALITY, type WhatsAppCardDTO } from "@server/channels/channel-connection.types";
import { STEP_STATE, WHATSAPP_STEP } from "@server/channels/social/checklist";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";
import { ROUTES } from "@server/shared/routes";

import { channelsApiClient } from "./channelsApiClient";
import { ACTION, CHECK_RESULT, META_BILLING_URL, META_WHATSAPP_MANAGER_URL, WHATSAPP } from "./channel-copy";
import { DisconnectDialog } from "./disconnect-dialog";
import { WhatsAppConnectButton } from "./whatsapp-connect-button";
import { BULK } from "./bulk-publish-copy";

const CHANNEL = SOCIAL_PLATFORM.WHATSAPP;
const FULL = "min-h-10 w-full md:w-auto";

/**
 * The WhatsApp card's buttons (connect-whatsapp ux.md "State matrix — WhatsApp card"). Never
 * disabled (ADR-0053): paid actions keep their place behind the Social selling lock.
 */
export function WhatsAppCardActions({ orgId, card }: { orgId: string; card: WhatsAppCardDTO }) {
  const router = useRouter();
  const [disconnectOpen, setDisconnectOpen] = useState(false);

  const check = useMutation(() => channelsApiClient.checkNow(orgId, CHANNEL), {
    showToast: false,
    onSuccess: ({ result }) => {
      if (result === "ok") toast.success(CHECK_RESULT.ok);
      else if (result === "needs_reconnect") toast.error(CHECK_RESULT.needs_reconnect);
      else toast.error(CHECK_RESULT.unreachable(card.label));
      router.refresh();
    },
    onError: () => toast.error(CHECK_RESULT.unreachable(card.label)),
  });

  const disconnect = (
    <>
      <Button variant="ghost" className="min-h-10 text-destructive hover:text-destructive md:ml-auto" onClick={() => setDisconnectOpen(true)}>
        {ACTION.disconnect}
      </Button>
      <DisconnectDialog orgId={orgId} channel={CHANNEL} label={card.label} open={disconnectOpen} onOpenChange={setDisconnectOpen} />
    </>
  );

  if (card.state === CARD_STATE.SETTING_UP) return null;
  if (card.state === CARD_STATE.NOT_CONNECTED) {
    return <WhatsAppConnectButton orgId={orgId} label={card.setupFailed ? ACTION.tryAgain : WHATSAPP.connect} />;
  }
  if (card.state === CARD_STATE.NEEDS_RECONNECT) {
    return (
      <div className="flex w-full flex-col gap-2 md:flex-row md:items-end">
        <WhatsAppConnectButton orgId={orgId} label={ACTION.reconnect} />
        {disconnect}
      </div>
    );
  }

  const next = card.checklist?.find((row) => row.state === STEP_STATE.NEXT);
  return (
    <div className="flex w-full flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
      {card.paymentSet === false && (
        <Button asChild className={FULL}>
          <a href={META_BILLING_URL} target="_blank" rel="noopener noreferrer">
            {WHATSAPP.addPayment}
          </a>
        </Button>
      )}
      {card.quality === NUMBER_QUALITY.RED && (
        <Button asChild variant="outline" className={FULL}>
          <a href={META_WHATSAPP_MANAGER_URL} target="_blank" rel="noopener noreferrer">
            {ACTION.why}
          </a>
        </Button>
      )}
      {next?.step === WHATSAPP_STEP.AUTO_REPLIES && (
        <Button asChild variant={card.paymentSet === false ? "outline" : "default"} className={FULL}>
          <Link href={ROUTES.org.inboxSettings(orgId)}>{WHATSAPP.steps.auto_replies}</Link>
        </Button>
      )}
      <Button asChild variant="outline" className={FULL}>
        <Link href={ROUTES.org.channelBulk(orgId, CHANNEL)}>{BULK.whatsappEntry}</Link>
      </Button>
      {card.stale && (
        <LockedAction feature={FEATURE.SOCIAL_SELLING} label={ACTION.checkNow} variant="outline" className={FULL}>
          <Button variant="outline" className={FULL} pending={check.isLoading} onClick={() => void check.mutate().catch(() => undefined)}>
            {check.isLoading ? WHATSAPP.checking : ACTION.checkNow}
          </Button>
        </LockedAction>
      )}
      {disconnect}
    </div>
  );
}
