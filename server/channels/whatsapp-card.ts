import type { ConnectionRow } from "./channel-connection.repository";
import {
  CARD_STATE,
  CONNECTION_ERROR,
  CONNECTION_STATE,
  SETTLE_STATE,
  numberHealth,
  type SettleState,
  type ConnectionError,
  type NumberHealthDTO,
  type WhatsAppCardDTO,
  type WhatsAppCardFacts,
} from "./channel-connection.types";
import { whatsappChecklist } from "./social/checklist";
import { CATALOGUE_LINE } from "./whatsapp-catalogue/catalogue-view.types";
import { SOCIAL_PLATFORM, SOCIAL_PLATFORM_LABELS } from "./social/types";

/** The WhatsApp card read from the shop's row (connect-whatsapp ux.md, D5, R9–R11, R14); pure. */

const DAY_MS = 86_400_000;
/** What the checklist reads as when the caller has no outside facts (a pass, not the page). */
export const NO_FACTS: WhatsAppCardFacts = { limitSet: false, autoRepliesOn: false, catalogue: null };
type Person = { name: string | null; email: string | null } | null;
const nameOf = (person: Person) => (person ? (person.name ?? person.email ?? null) : null);

/** "+91 98765 43210" → "+91 98•••• 4321": enough for the shop to know it, not enough to copy (Q8). */
export function maskNumber(display: string): string {
  const parts = display.trim().split(/\s+/);
  const code = parts[0]?.startsWith("+") && parts.length > 1 ? parts.shift() : null;
  const digits = parts.join("").replace(/\D/g, "");
  if (digits.length < 7) return [code, "••••"].filter(Boolean).join(" ");
  return [code, `${digits.slice(0, 2)}••••`, digits.slice(-4)].filter(Boolean).join(" ");
}

function healthOf(raw: unknown): NumberHealthDTO | null {
  const parsed = numberHealth.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function whatsappCard(
  row: ConnectionRow | undefined,
  open: boolean,
  facts: WhatsAppCardFacts,
  now: Date,
  toSettle = 0,
): WhatsAppCardDTO | null {
  const live = row !== undefined && row.state !== CONNECTION_STATE.DISCONNECTED && row.state !== CONNECTION_STATE.SETUP_FAILED;
  if (!live && !open) return null;
  const connected = row?.state === CONNECTION_STATE.CONNECTED;
  const health = live ? healthOf(row.healthJson) : null;
  const disconnected = row?.state === CONNECTION_STATE.DISCONNECTED;
  return {
    state: !live
      ? CARD_STATE.NOT_CONNECTED
      : row.state === CONNECTION_STATE.SETTING_UP
        ? CARD_STATE.SETTING_UP
        : connected
          ? CARD_STATE.CONNECTED
          : CARD_STATE.NEEDS_RECONNECT,
    label: SOCIAL_PLATFORM_LABELS[SOCIAL_PLATFORM.WHATSAPP],
    number: health?.displayNumber ? maskNumber(health.displayNumber) : null,
    displayName: health?.displayName ?? null,
    quality: health?.quality ?? null,
    paymentSet: health ? health.paymentSet : null,
    connectedBy: live ? nameOf(row.connectedBy) : null,
    connectedAt: live ? (row.connectedAt?.toISOString() ?? null) : null,
    disconnectedBy: disconnected ? nameOf(row.disconnectedBy) : null,
    disconnectedAt: disconnected ? (row.disconnectedAt?.toISOString() ?? null) : null,
    lastCheckedAt: connected ? (row.lastCheckedAt?.toISOString() ?? null) : null,
    stale: connected && (!row.lastCheckedAt || now.getTime() - row.lastCheckedAt.getTime() > DAY_MS),
    reason: row?.state === CONNECTION_STATE.NEEDS_RECONNECT ? ((row.lastErrorCode as ConnectionError | null) ?? null) : null,
    setupFailed: row?.state === CONNECTION_STATE.SETUP_FAILED && row.lastErrorCode === CONNECTION_ERROR.SETUP_FAILED,
    checklist: connected
      ? whatsappChecklist({
          connected,
          limitSet: facts.limitSet,
          // Settled and handed over (import U2 seam), or our first send finished (whatsapp-catalogue Q20).
          catalogueDone: row.settleState === SETTLE_STATE.DONE || (facts.catalogue !== null && facts.catalogue.line !== CATALOGUE_LINE.FIRST_USE),
          templatesApproved: false,
          autoRepliesOn: facts.autoRepliesOn,
        })
      : null,
    settle: connected ? { state: (row.settleState as SettleState | null) ?? null, toSettle } : null,
    catalogue: live ? facts.catalogue : null,
  };
}
