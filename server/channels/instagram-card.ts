import type { ConnectionRow } from "./channel-connection.repository";
import { isSocialOpen } from "./channel-availability";
import {
  CARD_STATE,
  CONNECTION_STATE,
  SOCIAL_ACCOUNT_KIND,
  type ConnectionError,
  type InstagramCardDTO,
  type SocialAccountKind,
} from "./channel-connection.types";
import { checklist } from "./social/checklist";
import { SOCIAL_PLATFORM, SOCIAL_PLATFORM_LABELS } from "./social/types";

const DAY_MS = 86_400_000;
const nameOf = (person: { name: string | null; email: string | null } | null) => (person ? (person.name ?? person.email ?? null) : null);

const asKind = (raw: string | null): SocialAccountKind | null =>
  (Object.values(SOCIAL_ACCOUNT_KIND) as string[]).includes(raw ?? "") ? (raw as SocialAccountKind) : null;

/**
 * The Instagram card (connect-instagram D4, ux.md). Shown once Instagram is open, or while the shop
 * still has a live connection. First post and Comment-to-DM read as not done until their modules
 * ship (Q19): there is no post or comment rule to read yet.
 */
export function instagramCard(row: ConnectionRow | undefined, now: Date): InstagramCardDTO | null {
  const live = row !== undefined && row.state !== CONNECTION_STATE.DISCONNECTED;
  if (!live && !isSocialOpen(SOCIAL_PLATFORM.INSTAGRAM)) return null;
  const connected = row?.state === CONNECTION_STATE.CONNECTED;
  const messagesOff = connected && row.messagesOffAt !== null;
  return {
    state: !live ? CARD_STATE.NOT_CONNECTED : connected ? CARD_STATE.CONNECTED : CARD_STATE.NEEDS_RECONNECT,
    label: SOCIAL_PLATFORM_LABELS[SOCIAL_PLATFORM.INSTAGRAM],
    username: live ? row.externalUsername : null,
    accountKind: live ? asKind(row.externalAccountKind) : null,
    connectedBy: nameOf(row?.connectedBy ?? null),
    connectedAt: row?.connectedAt?.toISOString() ?? null,
    disconnectedBy: row?.state === CONNECTION_STATE.DISCONNECTED ? nameOf(row.disconnectedBy) : null,
    disconnectedAt: row?.state === CONNECTION_STATE.DISCONNECTED ? (row.disconnectedAt?.toISOString() ?? null) : null,
    lastCheckedAt: live ? (row.lastCheckedAt?.toISOString() ?? null) : null,
    stale: live && (!row.lastCheckedAt || now.getTime() - row.lastCheckedAt.getTime() > DAY_MS),
    reason: row?.state === CONNECTION_STATE.NEEDS_RECONNECT ? ((row.lastErrorCode as ConnectionError | null) ?? null) : null,
    messagesOff,
    checklist: connected
      ? checklist({
          connected,
          repliesAsked: row.repliesAskedAt !== null,
          messageArrived: row.firstMessageAt !== null,
          messagesOff,
          posted: false,
          commentRuleOn: false,
        })
      : null,
  };
}
