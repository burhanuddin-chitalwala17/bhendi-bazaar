import type { ReactNode } from "react";
import Link from "next/link";

import { CARD_STATE, NUMBER_QUALITY, SETTLE_STATE, type WhatsAppCardDTO } from "@server/channels/channel-connection.types";
import { WHATSAPP_STEP, setupDone } from "@server/channels/social/checklist";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";
import { ROUTES } from "@server/shared/routes";
import { Button } from "@/components/ui/button";
import { PlatformMark } from "@/components/ui/icons/platform-marks";

import { ChannelCardShell } from "./channel-card-shell";
import { ChannelSetupChecklist, type ChecklistRow } from "./channel-setup-checklist";
import { CARD, CHIP, REASON, WHATSAPP, lastChecked } from "./channel-copy";
import { ExpandableLine } from "./expandable-line";
import { WHATSAPP_SETTLE } from "./settle-copy";
import { WhatsAppCardActions } from "./whatsapp-card-actions";
import { WhatsAppCatalogueLine } from "./whatsapp-catalogue-line";
import { WhatsAppSettingUp } from "./whatsapp-setting-up";
import { WhatsAppUnreadable } from "./whatsapp-unreadable";

/** The Catalogue step's words (whatsapp-catalogue-import ux "Card step texts", Journey 4). */
const catalogueLabel = (settle: WhatsAppCardDTO["settle"]) =>
  settle?.state === SETTLE_STATE.OPEN
    ? WHATSAPP_SETTLE.cardToSettle(settle.toSettle)
    : settle?.state === SETTLE_STATE.DONE
      ? WHATSAPP_SETTLE.cardAllIn
      : settle?.state === SETTLE_STATE.UNREADABLE
        ? WHATSAPP_SETTLE.unreadable
        : WHATSAPP.steps.catalogue;

/** A step's label as a link to its own screen. */
const linkTo = (href: string) =>
  function StepLink(label: ReactNode) {
    return (
      <Button asChild variant="ghost" className="h-auto min-h-10 w-full justify-start whitespace-normal p-0 font-normal hover:bg-transparent">
        <Link href={href}>{label}</Link>
      </Button>
    );
  };

const chipFor = (card: WhatsAppCardDTO) => {
  if (card.state === CARD_STATE.NEEDS_RECONNECT) return { tone: "problem" as const, text: CHIP.needsReconnect };
  if (card.state === CARD_STATE.CONNECTED && card.quality === NUMBER_QUALITY.RED) return { tone: "problem" as const, text: WHATSAPP.qualityLowChip };
  if (card.state === CARD_STATE.CONNECTED) return { tone: "connected" as const, text: CHIP.connected };
  // Setting up has no badge (ux.md): the card's own line says what is happening.
  if (card.state === CARD_STATE.SETTING_UP) return undefined;
  return { tone: "muted" as const, text: CHIP.notConnected };
};

/**
 * The WhatsApp card (connect-whatsapp ux.md "State matrix — WhatsApp card"), after Instagram's.
 * Renders on the server; the buttons and the Setting up poll are the client leaves.
 */
export function WhatsAppCard({ orgId, card }: { orgId: string; card: WhatsAppCardDTO }) {
  const connected = card.state === CARD_STATE.CONNECTED;
  const live = card.state !== CARD_STATE.NOT_CONNECTED && card.state !== CARD_STATE.SETTING_UP;
  const done = card.checklist !== null && setupDone(card.checklist);
  const rows: ChecklistRow[] = (card.checklist ?? []).map((row) => ({
    ...row,
    label: row.step === WHATSAPP_STEP.CATALOGUE ? catalogueLabel(card.settle) : WHATSAPP.steps[row.step],
    open:
      row.step === WHATSAPP_STEP.CATALOGUE && card.settle?.state === SETTLE_STATE.OPEN
        ? linkTo(ROUTES.org.channelListings(orgId, SOCIAL_PLATFORM.WHATSAPP))
        : row.step === WHATSAPP_STEP.AUTO_REPLIES
          ? linkTo(ROUTES.org.inboxSettings(orgId))
          : row.step === WHATSAPP_STEP.SPENDING_LIMIT
            ? linkTo(ROUTES.org.messaging(orgId, { limit: true }))
            : row.step === WHATSAPP_STEP.TEMPLATES
              ? linkTo(ROUTES.org.messageTemplates(orgId))
              : undefined,
  }));
  const quality = card.quality ? (WHATSAPP.quality[card.quality] ?? null) : null;
  const health = WHATSAPP.health(quality, card.paymentSet === true);

  return (
    <ChannelCardShell
      label={card.label}
      purpose={WHATSAPP.purpose}
      mark={<PlatformMark name="whatsapp" size="md" />}
      chip={chipFor(card)}
      actions={<WhatsAppCardActions orgId={orgId} card={card} />}
    >
      {card.state === CARD_STATE.NOT_CONNECTED && (
        <>
          {card.setupFailed ? (
            <p className="font-medium text-warning">{REASON.setup_failed(card.label)}</p>
          ) : (
            card.disconnectedAt && <p>{CARD.disconnectedBy(card.disconnectedBy, card.disconnectedAt)}</p>
          )}
          <p>{WHATSAPP.firstUse}</p>
          <p>{WHATSAPP.privacy}</p>
          <p className="text-muted-foreground">{WHATSAPP.whatChanges}</p>
        </>
      )}
      {card.state === CARD_STATE.SETTING_UP && <WhatsAppSettingUp orgId={orgId} since={card.connectedAt} />}
      {card.state === CARD_STATE.NEEDS_RECONNECT && <p>{WHATSAPP.reason(card.reason)}</p>}
      {live && (card.number || card.displayName) && <ExpandableLine>{WHATSAPP.account(card.number, card.displayName)}</ExpandableLine>}
      {connected && card.paymentSet === false && <p className="font-medium text-warning">{WHATSAPP.noPayment}</p>}
      {connected && card.quality === NUMBER_QUALITY.RED && <p className="font-medium text-destructive">{WHATSAPP.qualityLow}</p>}
      {connected && done && health && <p>{health}</p>}
      {live && card.connectedAt && <ExpandableLine>{CARD.connectedBy(card.connectedBy, card.connectedAt)}</ExpandableLine>}
      {connected && card.lastCheckedAt && <p className={card.stale ? "font-medium text-warning" : undefined}>{lastChecked(card.lastCheckedAt)}</p>}
      {live && card.catalogue && <WhatsAppCatalogueLine orgId={orgId} catalogue={card.catalogue} />}
      {connected && !done && <ChannelSetupChecklist label={WHATSAPP.stepsLabel} rows={rows} waitingText={WHATSAPP.waiting} />}
      {connected && card.settle?.state === SETTLE_STATE.UNREADABLE && <WhatsAppUnreadable orgId={orgId} />}
      {connected && done && <p>{WHATSAPP.setupDone}</p>}
    </ChannelCardShell>
  );
}
