import { randomUUID } from "node:crypto";
import { decryptSecret } from "@server/shared/crypto";
import { channelConnectionRepository } from "./channel-connection.repository";
import { CONNECTION_STATE } from "./channel-connection.types";
import { connectionLaneRepository, LANE } from "./connection-lane.repository";
import type { SendOutcome } from "./conversation-source.types";
import { MetaError } from "./providers/meta/errors";
import { whatsappMessages, type TemplateMessage } from "./providers/meta/whatsapp-messages";
import { SOCIAL_ERROR, SOCIAL_PLATFORM } from "./social/types";

/**
 * `WhatsAppPort.sendTemplate` (whatsapp-sending D1, D2): a template from the shop's connected number,
 * under the number's `messages` lease (A-D9) so it never overlaps the inbox's sends. Only campaigns may
 * call it — every business-initiated message passes its checks first; module-boundaries enforces that.
 */

/** Longer than the Graph client's ten-second timeout, so a lease never ends under a call in flight. */
const LEASE_SECONDS = 30;

export type TemplateSend = Omit<TemplateMessage, "language"> & { language: string };

export function createWhatsAppPort(deps: { messages?: ReturnType<typeof whatsappMessages> } = {}) {
  const messages = deps.messages ?? whatsappMessages();
  return {
    /** Never throws a platform's error: it answers an outcome, as the inbox's sends do. */
    async sendTemplate(orgId: string, message: TemplateSend): Promise<SendOutcome> {
      const connection = await channelConnectionRepository.find(orgId, SOCIAL_PLATFORM.WHATSAPP);
      const secrets = connection ? await channelConnectionRepository.secretsById(connection.id) : null;
      if (!connection || !secrets?.accessToken || !connection.externalPhoneId || connection.state !== CONNECTION_STATE.CONNECTED) {
        return { outcome: "not-sent", error: SOCIAL_ERROR.AUTH, retryAfterSeconds: null };
      }
      const holder = randomUUID();
      if (!(await connectionLaneRepository.claim(connection.id, LANE.MESSAGES, holder, LEASE_SECONDS))) return { outcome: "busy" };
      try {
        const { platformMessageId } = await messages.sendTemplate(decryptSecret(secrets.accessToken), connection.externalPhoneId, message);
        return { outcome: "sent", platformMessageId };
      } catch (error) {
        if (!(error instanceof MetaError)) {
          // Not Meta's answer: whether it left is unknown, and a duplicate is worse than a gap (ADR-0090).
          console.error(JSON.stringify({ scope: "channels.wa-send-template", connectionId: connection.id, error: (error as Error)?.name ?? "Error" }));
          return { outcome: "uncertain" };
        }
        if (error.code === SOCIAL_ERROR.UNCERTAIN) return { outcome: "uncertain" };
        return { outcome: "not-sent", error: error.code, retryAfterSeconds: error.retryAfterSeconds };
      } finally {
        await connectionLaneRepository.release(connection.id, LANE.MESSAGES, holder).catch(() =>
          console.error(JSON.stringify({ scope: "channels.wa-send-template", connectionId: connection.id, error: "lease-release" })),
        );
      }
    },
  };
}

export type WhatsAppPort = ReturnType<typeof createWhatsAppPort>;

let current: WhatsAppPort | null = null;

/** The port campaigns sends through; a test swaps in one over a fake Graph client. */
export const whatsAppPort = {
  sendTemplate: (orgId: string, message: TemplateSend) => (current ??= createWhatsAppPort()).sendTemplate(orgId, message),
  use(port: WhatsAppPort | null): void {
    current = port;
  },
};
