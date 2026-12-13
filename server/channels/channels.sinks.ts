import { ACCOUNT_EVENT, FACT_KIND } from "@server/shared/social-events/facts";
import { registerSink } from "@server/shared/social-events/sinks";
import { channelConnectionRepository } from "./channel-connection.repository";
import { CONNECTION_ERROR } from "./channel-connection.types";
import { connectionHealth } from "./connection-health.service";
import { whatsappConnection } from "./whatsapp-connection.service";
import { socialOwnersRepository } from "./social-owners.repository";
import { instagramReconcile } from "./instagram-reconcile.service";
import { SOCIAL_PLATFORM } from "./social/types";

/**
 * Channels' own sinks, registered when the worker imports this file (ADR-0088 decision 4):
 * WhatsApp telling us the shop removed our app, or set its Business app up on another phone,
 * turns the card to Needs reconnecting and tells the shop once (meta-foundation D6); a change to the
 * number's quality, limit or name re-reads its health (connect-whatsapp D5). The daily check stays the backstop.
 */

const ENDING = {
  [ACCOUNT_EVENT.REMOVED]: CONNECTION_ERROR.REMOVED_IN_APP,
  [ACCOUNT_EVENT.OFFBOARDED]: CONNECTION_ERROR.OFFBOARDED,
} as const;
const HEALTH_CHANGED = new Set<string>([ACCOUNT_EVENT.QUALITY_CHANGED, ACCOUNT_EVENT.LIMIT_CHANGED, ACCOUNT_EVENT.NAME_CHANGED]);

registerSink({
  name: "channels.connection-health",
  kind: FACT_KIND.ACCOUNT_UPDATE,
  order: 0,
  async handle(facts) {
    const reread = new Set<string>();
    for (const fact of facts) {
      const reason = ENDING[fact.event as keyof typeof ENDING];
      // Conditional on a live row older than the notice: a repeat, or a notice older than a reconnect, writes nothing.
      if (reason) {
        const { connectionId: id, occurredAt: at } = fact;
        await connectionHealth.lost(id, reason, at, (db) => channelConnectionRepository.markRemoved(id, reason, at, db));
      } else if (HEALTH_CHANGED.has(fact.event)) reread.add(fact.connectionId);
    }
    // Meta's notice names the change, not always the new quality: the number is read again. A failed read
    // waits for the daily pass rather than holding the drain.
    for (const id of reread) {
      await whatsappConnection.refresh(id).catch((error: unknown) => {
        console.error(JSON.stringify({ scope: "channels.whatsapp", step: "notice-reread", connection: id, error: error instanceof Error ? error.name : "error" }));
      });
    }
  },
});

/**
 * Any message in proves the shop allowed access (connect-instagram D3): the first ticks Turn on
 * replies, and one newer than Meta's refusal clears the card's Needs you. Runs after the inbox's.
 */
registerSink({
  name: "channels.message-access",
  kind: FACT_KIND.INBOUND_MESSAGE,
  order: 100,
  async handle(facts) {
    const earliest = new Map<string, Date>();
    const latest = new Map<string, Date>();
    for (const fact of facts) {
      const first = earliest.get(fact.connectionId);
      if (!first || fact.occurredAt < first) earliest.set(fact.connectionId, fact.occurredAt);
      const last = latest.get(fact.connectionId);
      if (!last || fact.occurredAt > last) latest.set(fact.connectionId, fact.occurredAt);
    }
    for (const [id, first] of earliest) await channelConnectionRepository.markMessageArrived(id, first, latest.get(id) ?? first);
  },
});

/**
 * A message from an Instagram buyer starts the conversations re-read if none is running
 * (inbox-instagram D5): it runs while the account is active and stops on its own after 7 quiet days.
 */
registerSink({
  name: "channels.instagram-reconcile",
  kind: FACT_KIND.INBOUND_MESSAGE,
  order: 110,
  async handle(facts) {
    const earliest = new Map<string, Date>();
    for (const fact of facts) {
      if (fact.platform !== SOCIAL_PLATFORM.INSTAGRAM) continue;
      const first = earliest.get(fact.connectionId);
      if (!first || fact.occurredAt < first) earliest.set(fact.connectionId, fact.occurredAt);
    }
    if (earliest.size === 0) return;
    const owners = new Map((await socialOwnersRepository.of([...earliest.keys()])).map((row) => [row.id, row.orgId]));
    for (const [connectionId, first] of earliest) {
      const orgId = owners.get(connectionId);
      if (orgId) await instagramReconcile.start(connectionId, orgId, first);
    }
  },
});
