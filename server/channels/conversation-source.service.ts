import { randomUUID } from "node:crypto";
import { channelConnectionRepository } from "./channel-connection.repository";
import { CONNECTION_STATE, type ConnectionChannel } from "./channel-connection.types";
import { INBOX_TAB_NOTE } from "./conversation-source.types";
import { connectionLaneRepository, LANE } from "./connection-lane.repository";
import type {
  ActionOutcome,
  ConversationAction,
  ConversationRef,
  ConversationSource,
  InboxTabNote,
  OutgoingMessage,
  ProfileOutcome,
  ReplyButton,
  ReplyWindow,
  SendOutcome,
  WindowInput,
} from "./conversation-source.types";
import { instagramConversationSource } from "./instagram/inbox-source";
import { MetaError } from "./providers/meta/errors";
import { whatsappConversationSource } from "./whatsapp/inbox-source";
import { SOCIAL_ERROR, SOCIAL_PLATFORM } from "./social/types";

/**
 * The inbox's way to a platform (inbox-core D7). Each platform's source registers here; a send runs
 * under the account's `messages` lease (A-D9), so one account's sends never overlap.
 */

/** Longer than the Graph client's ten-second timeout, so a lease never ends under a call in flight. */
const LEASE_SECONDS = 30;

const sources = new Map<string, ConversationSource>();

/** A profile the platform could not give now; any other refusal (no consent, unknown person) will not change. */
const PROFILE_LATER: readonly string[] = [SOCIAL_ERROR.UNAVAILABLE, SOCIAL_ERROR.RATE_LIMITED, SOCIAL_ERROR.UNCERTAIN];

export function registerConversationSource(source: ConversationSource): void {
  if (sources.has(source.platform)) throw new Error(`A conversation source for "${source.platform}" is registered twice`);
  sources.set(source.platform, source);
}

/** Test seam: forget every source. */
export function resetConversationSources(): void {
  sources.clear();
}

/** The platforms whose inbox is built (inbox-instagram unit 2, inbox-whatsapp unit 2). A test resets and registers its own. */
export function registerBuiltSources(): void {
  if (!sources.has(SOCIAL_PLATFORM.INSTAGRAM)) registerConversationSource(instagramConversationSource());
  if (!sources.has(SOCIAL_PLATFORM.WHATSAPP)) registerConversationSource(whatsappConversationSource());
}
registerBuiltSources();

/** The shop's live connection, or null when it is gone from the shop or not connected. */
async function liveConnection(orgId: string, connectionId: string) {
  const connection = await channelConnectionRepository.byId(connectionId);
  return connection && connection.orgId === orgId && connection.state === CONNECTION_STATE.CONNECTED ? connection : null;
}

export const conversationSources = {
  /** Whether a platform's inbox is built: a thread on one that is not cannot be answered yet. */
  has(platform: string): boolean {
    return sources.has(platform);
  },

  /**
   * What the tab says above its list (inbox-instagram D6): message access off while Meta's last refusal
   * is newer than any message in. Only for a connected account; a disconnected one has its own box.
   */
  async tabNotes(orgId: string, platform: string): Promise<InboxTabNote[]> {
    if (!sources.has(platform)) return [];
    const connection = await channelConnectionRepository.find(orgId, platform as ConnectionChannel);
    if (!connection || connection.state !== CONNECTION_STATE.CONNECTED) return [];
    return connection.messagesOffAt ? [INBOX_TAB_NOTE.MESSAGES_OFF] : [];
  },

  /** The reply window now (D3); null when the platform has no source. */
  window(platform: string, input: WindowInput): ReplyWindow | null {
    return sources.get(platform)?.window(input) ?? null;
  },

  /** What a thread's ⋯ may offer (R7); nothing for a platform with no source. */
  actions(platform: string, kind: ConversationRef["kind"]): readonly ConversationAction[] {
    return sources.get(platform)?.actions(kind) ?? [];
  },

  /** When a private reply to a comment made then closes (spec R4); null where the platform has none. */
  privateReplyClosesAt(platform: string, commentAt: Date): Date | null {
    return sources.get(platform)?.privateReplyClosesAt?.(commentAt) ?? null;
  },

  /**
   * Hides or shows a comment (inbox-instagram D4). Idempotent on the platform, so no lease: a lost
   * answer is a failure the member may simply repeat.
   */
  async setCommentHidden(orgId: string, platform: string, connectionId: string, commentId: string, hidden: boolean): Promise<ActionOutcome> {
    const source = sources.get(platform);
    if (!source?.setCommentHidden) return { outcome: "failed", error: SOCIAL_ERROR.REFUSED };
    if (!(await liveConnection(orgId, connectionId))) return { outcome: "failed", error: SOCIAL_ERROR.AUTH };
    try {
      await source.setCommentHidden(connectionId, commentId, hidden);
      return { outcome: "done" };
    } catch (error) {
      if (!(error instanceof MetaError)) {
        console.error(JSON.stringify({ scope: "channels.conversation-hide", connectionId, error: (error as Error)?.name ?? "Error" }));
        return { outcome: "failed", error: SOCIAL_ERROR.UNAVAILABLE };
      }
      return { outcome: "failed", error: error.code === SOCIAL_ERROR.UNCERTAIN ? SOCIAL_ERROR.UNAVAILABLE : error.code };
    }
  },

  /**
   * A message's file, fetched on open (inbox-core D2): null when the platform has no source, the connection
   * is not the shop's and connected, or the platform would not give it. Never a platform's error.
   */
  async fetchMedia(orgId: string, platform: string, connectionId: string, attachmentRef: string): Promise<{ bytes: Buffer; mimeType: string | null } | null> {
    const source = sources.get(platform);
    if (!source || !(await liveConnection(orgId, connectionId))) return null;
    try {
      return await source.fetchMedia(connectionId, attachmentRef);
    } catch (error) {
      console.error(JSON.stringify({ scope: "channels.conversation-media", connectionId, error: (error as Error)?.name ?? "Error" }));
      return null;
    }
  },

  /**
   * Our product behind each item of a buyer's cart (inbox-whatsapp D4), read from what we sent the platform's
   * catalogue: only for the shop's own connection, connected or not, so an old thread's card still reads.
   */
  async catalogueProducts(orgId: string, platform: string, connectionId: string, retailerIds: readonly string[]): Promise<Map<string, string>> {
    const source = sources.get(platform);
    const connection = await channelConnectionRepository.byId(connectionId);
    if (!source?.catalogueProducts || connection?.orgId !== orgId) return new Map();
    return await source.catalogueProducts(connectionId, retailerIds);
  },

  /**
   * The shop's starter questions on every connected platform that shows them (enquiry-autoreplies D7): replaced
   * whole, empty clears them. Idempotent, so no lease. A platform that is busy or down throws for the job to retry;
   * any other refusal is logged and left, since the next save sets the list again.
   */
  async setStarterQuestions(orgId: string, items: readonly ReplyButton[]): Promise<number> {
    let set = 0;
    for (const source of sources.values()) {
      if (!source.setStarterQuestions) continue;
      const connection = await channelConnectionRepository.find(orgId, source.platform as ConnectionChannel);
      if (!connection || connection.state !== CONNECTION_STATE.CONNECTED) continue;
      try {
        await source.setStarterQuestions(connection.id, items);
        set += 1;
      } catch (error) {
        const code = error instanceof MetaError ? error.code : null;
        if (code === SOCIAL_ERROR.UNAVAILABLE || code === SOCIAL_ERROR.RATE_LIMITED) throw error;
        console.error(JSON.stringify({ scope: "channels.starter-questions", connectionId: connection.id, error: code ?? (error as Error)?.name ?? "Error" }));
      }
    }
    return set;
  },

  /** Whether the platform's messages leave the person unnamed, so the inbox asks their profile (inbox-instagram Q16). */
  namesPeople(platform: string): boolean {
    return typeof sources.get(platform)?.personProfile === "function";
  },

  /**
   * The person's name and handle, for the shop's own connected account (inbox-instagram Q16). Never a platform's
   * error: one it may answer later (down, busy, unsure) is `later`; any other refusal is `none`.
   */
  async personProfile(orgId: string, platform: string, connectionId: string, personKey: string): Promise<ProfileOutcome> {
    const source = sources.get(platform);
    if (!source?.personProfile || !(await liveConnection(orgId, connectionId))) return { outcome: "none" };
    try {
      return { outcome: "found", ...(await source.personProfile(connectionId, personKey)) };
    } catch (error) {
      if (!(error instanceof MetaError)) {
        console.error(JSON.stringify({ scope: "channels.person-profile", connectionId, error: (error as Error)?.name ?? "Error" }));
        return { outcome: "later" };
      }
      return PROFILE_LATER.includes(error.code) ? { outcome: "later" } : { outcome: "none" };
    }
  },

  /** "typing…" in a thread (enquiry-autoreplies D3): a courtesy, safe to lose, so it never throws and takes no lease. */
  async typing(orgId: string, platform: string, conversation: ConversationRef): Promise<void> {
    const source = sources.get(platform);
    if (!source || !(await liveConnection(orgId, conversation.connectionId))) return;
    await source.typing(conversation).catch((error: unknown) =>
      console.error(JSON.stringify({ scope: "channels.conversation-typing", connectionId: conversation.connectionId, error: (error as Error)?.name ?? "Error" })),
    );
  },

  /** One send, for the shop that holds the connection. Never throws a platform's error: it answers an outcome. */
  async send(orgId: string, platform: string, message: OutgoingMessage): Promise<SendOutcome> {
    const source = sources.get(platform);
    // A missing source or a connection gone from the shop is a send that never left.
    if (!source) return { outcome: "not-sent", error: SOCIAL_ERROR.REFUSED, retryAfterSeconds: null };
    const connection = await liveConnection(orgId, message.conversation.connectionId);
    if (!connection) return { outcome: "not-sent", error: SOCIAL_ERROR.AUTH, retryAfterSeconds: null };

    const holder = randomUUID();
    if (!(await connectionLaneRepository.claim(connection.id, LANE.MESSAGES, holder, LEASE_SECONDS))) return { outcome: "busy" };
    try {
      const { platformMessageId } = await source.send(message);
      return { outcome: "sent", platformMessageId };
    } catch (error) {
      if (!(error instanceof MetaError)) {
        // Not a platform's answer: whether the call left is unknown, and a duplicate is worse than a gap (ADR-0090).
        console.error(JSON.stringify({ scope: "channels.conversation-send", connectionId: connection.id, error: (error as Error)?.name ?? "Error" }));
        return { outcome: "uncertain" };
      }
      if (error.code === SOCIAL_ERROR.UNCERTAIN) return { outcome: "uncertain" };
      return { outcome: "not-sent", error: error.code, retryAfterSeconds: error.retryAfterSeconds };
    } finally {
      // A lease left to expire costs 30 s; a thrown release would turn a send that went into a failure.
      await connectionLaneRepository.release(connection.id, LANE.MESSAGES, holder).catch(() =>
        console.error(JSON.stringify({ scope: "channels.conversation-send", connectionId: connection.id, error: "lease-release" })),
      );
    }
  },
};
