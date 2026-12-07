import { decryptSecret, encryptSecret, needsReencryption } from "@server/shared/crypto";
import { NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import { recordAdminActionIn } from "@server/shared/audit/audit.service";
import { channelConnectionRepository } from "./channel-connection.repository";
import { connectionPassesRepository } from "./channel-connection-passes.repository";
import { CONNECTION_ERROR, CONNECTION_STATE } from "./channel-connection.types";
import { socialPlan } from "./channel-plan";
import { connectionHealth } from "./connection-health.service";
import { MetaError } from "./providers/meta/errors";
import { whatsappNumber, type WhatsAppNumber } from "./providers/meta/whatsapp-number";
import { SOCIAL_ERROR, SOCIAL_PLATFORM } from "./social/types";
import { whatsappSetup } from "./whatsapp-setup.service";
import { CHECK_NOW_GAP_MS } from "./instagram-connection.service";

/**
 * Keeping a WhatsApp number's card true (connect-whatsapp D5, R9–R11): its health read from Meta
 * daily and whenever Meta says the number changed. The business token does not expire on a clock,
 * so nothing is renewed; a lost token turns the card to Needs reconnecting and tells the shop once.
 */

export type HealthOutcome = "ok" | "needs_reconnect" | "unreachable" | "gone";
const CHANNEL = SOCIAL_PLATFORM.WHATSAPP;

const log = (step: string, id: string, error: unknown) =>
  console.error(JSON.stringify({ scope: "channels.whatsapp", step, connection: id, error: error instanceof MetaError ? error.code : "error" }));

export function whatsappConnectionService(number: WhatsAppNumber = whatsappNumber()) {
  return {
    /** One read of the number and its account, recorded as the card's health and "Last checked". */
    async refresh(connectionId: string, now = new Date()): Promise<HealthOutcome> {
      const row = await connectionPassesRepository.forSetup(connectionId);
      if (!row || row.state !== CONNECTION_STATE.CONNECTED || !row.accessToken || !row.externalBusinessId || !row.externalPhoneId) return "gone";
      try {
        const health = await number.health(decryptSecret(row.accessToken), row.externalBusinessId, row.externalPhoneId);
        await channelConnectionRepository.markChecked(row.id, now, undefined, health);
        return "ok";
      } catch (error) {
        if (error instanceof MetaError && error.code === SOCIAL_ERROR.AUTH) {
          const reason = CONNECTION_ERROR.REVOKED;
          await connectionHealth.lost(row.id, reason, now, (db) => channelConnectionRepository.markNeedsReconnect(row.id, reason, now, db));
          return "needs_reconnect";
        }
        if (error instanceof MetaError) {
          log("health", row.id, error);
          return "unreachable";
        }
        throw error;
      }
    },

    /**
     * The daily pass (D5), from `channels.maintain`: each connected number held by a shop with Social
     * selling read once and its token re-sealed under the current key; a setup whose job was lost ended.
     */
    async maintain(isSuspended: (orgId: string) => Promise<boolean>, now = new Date()) {
      const summary = { checked: 0, needsReconnect: 0, unreachable: 0, resealed: 0, skipped: 0, locked: 0, failed: 0, setupEnded: 0 };
      const rows = await connectionPassesRepository.liveSocial(CHANNEL);
      const held = await socialPlan.allowed([...new Set(rows.map((r) => r.orgId))]);
      for (const row of rows) {
        try {
          if (await isSuspended(row.orgId)) summary.skipped++;
          else if (!held.has(row.orgId)) summary.locked++;
          else {
            const outcome = await this.refresh(row.id, now);
            if (outcome === "ok") summary.checked++;
            else if (outcome === "needs_reconnect") summary.needsReconnect++;
            else if (outcome === "unreachable") summary.unreachable++;
          }
          if (await reseal(row.id)) summary.resealed++;
        } catch (error) {
          // One bad row must not stop every other shop's check.
          summary.failed++;
          log("maintain", row.id, error);
        }
      }
      summary.setupEnded = await whatsappSetup.endStuck(now);
      return summary;
    },

    /** The card's poll while Setting up (ux.md "Setting up", "Slow"). */
    async settingUp(orgId: string): Promise<boolean> {
      return (await channelConnectionRepository.find(orgId, CHANNEL))?.state === CONNECTION_STATE.SETTING_UP;
    },

    /** "Check now" (ux.md "Stale"): answered from a check under a minute old rather than asking Meta again. */
    async check(orgId: string, now = new Date()): Promise<Exclude<HealthOutcome, "gone">> {
      await socialPlan.assert(orgId);
      const row = await channelConnectionRepository.find(orgId, CHANNEL);
      if (!row || row.state !== CONNECTION_STATE.CONNECTED) throw new NotFoundError("Connection");
      if (row.lastCheckedAt && now.getTime() - row.lastCheckedAt.getTime() < CHECK_NOW_GAP_MS) return "ok";
      const outcome = await this.refresh(row.id, now);
      if (outcome === "gone") throw new NotFoundError("Connection");
      return outcome;
    },

    /**
     * Disconnect (D7, R12, Q13): our app unsubscribed from the account (best effort), then the token
     * and PIN deleted and the record kept. The number is never deregistered: it stays the shop's.
     */
    async disconnect(orgId: string, userId: string, now = new Date()): Promise<void> {
      const found = await channelConnectionRepository.find(orgId, CHANNEL);
      if (!found || found.state === CONNECTION_STATE.DISCONNECTED) throw new NotFoundError("Connection");
      const row = await connectionPassesRepository.forSetup(found.id);
      // Before the token goes: it is the only thing that can ask Meta to stop sending (D7).
      if (row?.accessToken && row.externalBusinessId) {
        await number.unsubscribe(decryptSecret(row.accessToken), row.externalBusinessId).catch((error: unknown) => log("unsubscribe", found.id, error));
      }
      await prisma.$transaction(async (tx) => {
        // A sign-up that landed while Meta was asked holds a new token: that connection is not the one confirmed.
        const locked = await channelConnectionRepository.lockSecrets(tx, found.id);
        if (!locked || locked.state !== found.state || locked.accessToken !== (row?.accessToken ?? null)) throw new NotFoundError("Connection");
        const done = await channelConnectionRepository.disconnect(tx, orgId, CHANNEL, userId, now);
        if (!done) throw new NotFoundError("Connection");
        await recordAdminActionIn(tx, {
          adminId: userId,
          action: "channel.disconnect",
          resource: "ChannelConnection",
          resourceId: done.id,
          metadata: { orgId, channel: CHANNEL },
        });
      });
    },
  };
}

/** Re-seal under the current key after a key is added (channel-connectors D3), under the row lock. */
async function reseal(id: string): Promise<boolean> {
  return await prisma.$transaction(async (tx) => {
    const locked = await channelConnectionRepository.lockSecrets(tx, id);
    if (!locked?.accessToken || locked.state !== CONNECTION_STATE.CONNECTED || !needsReencryption(locked.accessToken)) return false;
    await channelConnectionRepository.saveSocialToken(tx, id, { accessToken: encryptSecret(decryptSecret(locked.accessToken)), accessTokenExpiresAt: null });
    return true;
  });
}

export const whatsappConnection = whatsappConnectionService();
