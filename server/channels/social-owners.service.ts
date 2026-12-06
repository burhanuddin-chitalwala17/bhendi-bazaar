import { CONNECTION_STATE, REMOVAL_REASONS } from "./channel-connection.types";
import { SOCIAL_PLATFORM, type SocialPlatform } from "./social/types";
import { socialOwnersRepository } from "./social-owners.repository";

/** Who a fact's connection belongs to: its shop, and the platform ids that are the shop itself. */
export interface SocialOwner {
  orgId: string;
  /** The account's own ids (Instagram account, WhatsApp number and business), so a sink can tell the shop's own comment from a person's. */
  selfIds: string[];
  /** The account people write to (the Instagram account, the WhatsApp number): what a thread is with (inbox-core Q20). */
  accountId: string | null;
  /** Whether the shop can act on the account now: the inbox's reply box says Reconnect when not (inbox-core ux). */
  connected: boolean;
}

/** A social platform a shop has connected at some time, and whether it is connected now (inbox-core R1). */
export interface SocialPlatformState {
  platform: SocialPlatform;
  connected: boolean;
  /** The account's @username where the platform has one (Instagram), without the @; null otherwise. */
  handle: string | null;
}

/** A social connection that has stood as it is long enough for retention to act (inbox-core D10). */
export interface SettledConnection {
  connectionId: string;
  disconnected: boolean;
  /** The account it is connected to now; null when disconnected, or when the account is not known. */
  liveAccountId: string | null;
}

type OwnerRow = { channel: string; state: string; externalAccountId: string | null; externalPhoneId: string | null };

// One kind of id per platform: a fallback could change kind later and make a live account's threads look past.
const accountOf = (row: OwnerRow) => (row.channel === SOCIAL_PLATFORM.WHATSAPP ? row.externalPhoneId : row.externalAccountId);

/**
 * The shop behind each social connection, for the domains whose sinks receive facts (inbox-core D2):
 * a fact names its connection, never its shop. No token is read.
 */
export const socialOwners = {
  async of(connectionIds: readonly string[]): Promise<Map<string, SocialOwner>> {
    const rows = await socialOwnersRepository.of([...new Set(connectionIds)]);
    return new Map(
      rows.map((row) => [
        row.id,
        {
          orgId: row.orgId,
          selfIds: [row.externalAccountId, row.externalPhoneId, row.externalBusinessId].filter((id): id is string => Boolean(id)),
          accountId: accountOf(row),
          connected: row.state === CONNECTION_STATE.CONNECTED,
        },
      ]),
    );
  },

  /** The social platforms a shop holds a connection for, connected or not: a disconnected one's chats stay readable (R13). */
  async platformsOf(orgId: string): Promise<SocialPlatformState[]> {
    const rows = await socialOwnersRepository.forOrg(orgId);
    return rows.map((row) => ({ platform: row.channel as SocialPlatform, connected: row.state === CONNECTION_STATE.CONNECTED, handle: row.externalUsername }));
  },

  /** Connections disconnected or removed, or on their present account, since at least `before`. */
  async settledBefore(before: Date): Promise<SettledConnection[]> {
    const rows = await socialOwnersRepository.settledBefore(before);
    const removal = new Set<string>(REMOVAL_REASONS);
    return rows.map((row) => {
      // Removed in the platform's app, long enough ago, counts as a disconnect: every thread goes, not only another account's.
      const removed =
        row.state === CONNECTION_STATE.NEEDS_RECONNECT && removal.has(row.lastErrorCode ?? "") && row.lastErrorAt !== null && row.lastErrorAt <= before;
      const disconnected = row.state === CONNECTION_STATE.DISCONNECTED || removed;
      return { connectionId: row.id, disconnected, liveAccountId: disconnected ? null : accountOf(row) };
    });
  },
};
