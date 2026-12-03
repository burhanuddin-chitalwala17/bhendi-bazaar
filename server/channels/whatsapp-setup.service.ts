import { randomInt } from "node:crypto";
import { decryptSecret, encryptSecret } from "@server/shared/crypto";
import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { connectionReadySpec } from "@server/shared/jobs/social-posts.job";
import { catalogueBeginSpec, submitStartersSpec } from "@server/shared/jobs/whatsapp-handoff.job";
import { listingReadSpec } from "./listing-read.job";
import { prisma } from "@server/shared/prisma";
import { channelConnectionRepository } from "./channel-connection.repository";
import { connectionPassesRepository } from "./channel-connection-passes.repository";
import { CONNECTION_ERROR, CONNECTION_STATE, SETUP_STEP, WHATSAPP_NUMBER_KIND, type SetupStep } from "./channel-connection.types";
import { socialPlan } from "./channel-plan";
import { connectionHealth } from "./connection-health.service";
import { MetaError, MetaShapeError } from "./providers/meta/errors";
import { whatsappNumber, type WhatsAppNumber } from "./providers/meta/whatsapp-number";
import { SOCIAL_ERROR, SOCIAL_PLATFORM } from "./social/types";

/**
 * Making a claimed WhatsApp number ready (connect-whatsapp D3, R6): each step re-runnable, its mark
 * on the connection, so a crash at any point resumes without a second subscription, contact sync or
 * registration. It ends Connected, Needs reconnecting, or failed holding nothing: never half set up.
 */

/** A temporary failure is retried by the queue until this long after the pop-up, then the setup fails (Q27). */
export const SETUP_GIVE_UP_MS = 30 * 60_000;
/** Longer than the Graph client's timeout: a claim this old with no step marked belongs to a job that died after asking. */
const SYNC_CLAIM_MS = 60_000;
/** The daily pass ends a setup still running this long after the pop-up: its job was lost (Q27). */
export const SETUP_STUCK_MS = 6 * 3_600_000;

const RANK: Record<SetupStep, number> = { [SETUP_STEP.SUBSCRIBED]: 1, [SETUP_STEP.CONTACTS]: 2, [SETUP_STEP.REGISTERED]: 2 };
const passed = (cursor: string | null, step: SetupStep) => cursor !== null && (RANK[cursor as SetupStep] ?? 0) >= RANK[step];

/** Meta may not have acted, or will answer later: the queue tries again. */
const TEMPORARY = new Set<string>([SOCIAL_ERROR.UNAVAILABLE, SOCIAL_ERROR.RATE_LIMITED, SOCIAL_ERROR.UNCERTAIN]);
/** The contact sync was refused or may have started: either way it is never asked again, and setup goes on. */
const SYNC_SETTLED = new Set<string>([SOCIAL_ERROR.UNCERTAIN, SOCIAL_ERROR.REFUSED, SOCIAL_ERROR.PERMISSION]);

export type SetupOutcome = "connected" | "needs_reconnect" | "failed" | "gone";

const log = (step: string, id: string, error: unknown) =>
  console.error(JSON.stringify({ scope: "channels.whatsapp-setup", step, connection: id, error: error instanceof MetaError ? error.code : error instanceof Error ? error.name : "error" }));

class Gone extends Error {}

export function whatsappSetupService(number: WhatsAppNumber = whatsappNumber()) {
  /** Nothing is kept (R6): our webhooks off where they may be on, the token deleted. */
  async function fail(id: string, token: string, businessId: string, now: Date): Promise<SetupOutcome> {
    await number.unsubscribe(token, businessId).catch((error: unknown) => log("unsubscribe", id, error));
    return (await channelConnectionRepository.endSetup(prisma, id, now, null)) ? "failed" : "gone";
  }

  async function mark(id: string, step: SetupStep): Promise<void> {
    if (!(await channelConnectionRepository.advanceSetup(id, { setupCursor: step }))) throw new Gone();
  }

  /** The PIN is made once and kept sealed, so a re-run registers with the same one, which Meta accepts. */
  async function pinFor(id: string, sealed: string | null): Promise<string> {
    if (sealed) return decryptSecret(sealed);
    await channelConnectionRepository.advanceSetup(id, { registeredPinSealed: encryptSecret(String(randomInt(0, 1_000_000)).padStart(6, "0")) });
    const stored = (await connectionPassesRepository.forSetup(id))?.registeredPinSealed;
    if (!stored) throw new Gone();
    return decryptSecret(stored);
  }

  return {
    async run(connectionId: string, now = new Date()): Promise<SetupOutcome> {
      const row = await connectionPassesRepository.forSetup(connectionId);
      if (!row || row.state !== CONNECTION_STATE.SETTING_UP || !row.accessToken || !row.externalBusinessId || !row.externalPhoneId) return "gone";
      const { id, orgId, externalBusinessId: businessId, externalPhoneId: phoneId } = row;
      const token = decryptSecret(row.accessToken);
      if (!(await socialPlan.can(orgId))) return await fail(id, token, businessId, now);

      try {
        if (!passed(row.setupCursor, SETUP_STEP.SUBSCRIBED)) {
          await number.subscribe(token, businessId);
          await mark(id, SETUP_STEP.SUBSCRIBED);
        }
        if (row.externalAccountKind === WHATSAPP_NUMBER_KIND.COEXISTENCE) {
          // Claimed before Meta is asked, so a crash after the call, or a twin job, never starts a second sync (consent-core Q12).
          if (await channelConnectionRepository.claimContactSync(id, now)) {
            try {
              await number.startContactSync(token, phoneId);
            } catch (error) {
              if (!(error instanceof MetaError) || !SYNC_SETTLED.has(error.code)) {
                await channelConnectionRepository.claimContactSync(id, null);
                throw error;
              }
              log("contact-sync", id, error);
            }
            await mark(id, SETUP_STEP.CONTACTS);
          } else if (!passed(row.setupCursor, SETUP_STEP.CONTACTS)) {
            // A fresh claim is a twin still asking Meta, which may give it back: wait rather than connect without the sync (Q30).
            const startedAt = (await connectionPassesRepository.forSetup(id))?.contactSyncStartedAt;
            if (startedAt && now.getTime() - startedAt.getTime() < SYNC_CLAIM_MS) throw new MetaError(SOCIAL_ERROR.UNAVAILABLE, "wa.contact-sync-twin");
            await mark(id, SETUP_STEP.CONTACTS);
          }
        } else if (!passed(row.setupCursor, SETUP_STEP.REGISTERED)) {
          await number.register(token, phoneId, await pinFor(id, row.registeredPinSealed));
          await mark(id, SETUP_STEP.REGISTERED);
        }
        const health = await number.health(token, businessId, phoneId);
        // Connected and the hand-overs commit together: each is asked once per connect.
        const connected = await prisma.$transaction(async (tx) => {
          if (!(await channelConnectionRepository.endSetup(tx, id, now, health))) return false;
          await enqueue(tx, submitStartersSpec, { orgId, connectionId: id });
          await enqueue(tx, catalogueBeginSpec, { orgId, connectionId: id });
          // The number's existing catalogue is read for settling (whatsapp-catalogue-import D1, R1).
          await enqueue(tx, listingReadSpec, { orgId, connectionId: id });
          await enqueue(tx, connectionReadySpec, { orgId, platform: SOCIAL_PLATFORM.WHATSAPP });
          return true;
        });
        return connected ? "connected" : "gone";
      } catch (error) {
        if (error instanceof Gone) {
          // A disconnect landed while Meta was asked: what we just subscribed would outlive its token.
          await number.unsubscribe(token, businessId).catch((e: unknown) => log("unsubscribe", id, e));
          return "gone";
        }
        if (error instanceof MetaError && error.code === SOCIAL_ERROR.AUTH) {
          const reason = CONNECTION_ERROR.REVOKED;
          await connectionHealth.lost(id, reason, now, (db) => channelConnectionRepository.markNeedsReconnect(id, reason, now, db));
          return "needs_reconnect";
        }
        const young = !row.connectedAt || now.getTime() - row.connectedAt.getTime() < SETUP_GIVE_UP_MS;
        if (error instanceof MetaError && TEMPORARY.has(error.code) && young) throw error;
        if (error instanceof MetaError || error instanceof MetaShapeError) {
          log("give-up", id, error);
          return await fail(id, token, businessId, now);
        }
        throw error;
      }
    },

    /** The daily pass's backstop (Q27): a setup whose job was lost ends failed, so the card offers Try again. */
    async endStuck(now = new Date()): Promise<number> {
      let ended = 0;
      for (const { id } of await connectionPassesRepository.setupStuck(new Date(now.getTime() - SETUP_STUCK_MS))) {
        try {
          const row = await connectionPassesRepository.forSetup(id);
          if (!row?.accessToken || !row.externalBusinessId) continue;
          if ((await fail(id, decryptSecret(row.accessToken), row.externalBusinessId, now)) === "failed") ended++;
        } catch (error) {
          // One bad row must not keep every other lost setup Setting up.
          log("end-stuck", id, error);
        }
      }
      return ended;
    },
  };
}

export const whatsappSetup = whatsappSetupService();
