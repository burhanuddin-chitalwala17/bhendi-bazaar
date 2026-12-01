import { decryptSecret, encryptSecret, needsReencryption } from "@server/shared/crypto";
import { prisma } from "@server/shared/prisma";
import { channelConnectionRepository } from "./channel-connection.repository";
import { connectionPassesRepository } from "./channel-connection-passes.repository";
import { CONNECTION_ERROR, CONNECTION_STATE } from "./channel-connection.types";
import { socialPlan } from "./channel-plan";
import { connectionHealth } from "./connection-health.service";
import { MetaError } from "./providers/meta/errors";
import { whatsappNumber, type WhatsAppNumber } from "./providers/meta/whatsapp-number";
import { SOCIAL_ERROR, SOCIAL_PLATFORM } from "./social/types";
import { whatsappSetup } from "./whatsapp-setup.service";

/**
 * Keeping a WhatsApp number's card true (connect-whatsapp D5, R9–R11): its health read from Meta
 * daily and whenever Meta says the number changed. The business token does not expire on a clock,
 * so nothing is renewed; a lost token turns the card to Needs reconnecting and tells the shop once.
 */

export type HealthOutcome = "ok" | "needs_reconnect" | "unreachable" | "gone";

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
      const rows = await connectionPassesRepository.liveSocial(SOCIAL_PLATFORM.WHATSAPP);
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
