import { randomUUID } from "node:crypto";
import { decryptSecret } from "@server/shared/crypto";
import { channelConnectionRepository } from "./channel-connection.repository";
import { CONNECTION_STATE } from "./channel-connection.types";
import { connectionLaneRepository, LANE } from "./connection-lane.repository";
import type { SendOutcome } from "./conversation-source.types";
import { MetaError } from "./providers/meta/errors";
import { whatsappMessages, type TemplateMessage } from "./providers/meta/whatsapp-messages";
import { whatsappTemplatesApi, type MetaTemplate, type TemplateDefinition } from "./providers/meta/whatsapp-templates";
import { SOCIAL_ERROR, SOCIAL_PLATFORM } from "./social/types";
import { CATALOGUE_STATE, catalogueRepository } from "./whatsapp-catalogue/catalogue.repository";

/**
 * `WhatsAppPort.sendTemplate` (whatsapp-sending D1, D2): a template from the shop's connected number,
 * under the number's `messages` lease (A-D9) so it never overlaps the inbox's sends. Only campaigns may
 * call it — every business-initiated message passes its checks first; module-boundaries enforces that.
 */

/** Longer than the Graph client's ten-second timeout, so a lease never ends under a call in flight. */
const LEASE_SECONDS = 30;

export type TemplateSend = Omit<TemplateMessage, "language"> & { language: string };
export type { MetaTemplate, TemplateDefinition };

/** What became of a template submission (whatsapp-sending D5). A lost answer may have made it: the daily look adopts it by name. */
export type TemplateCreateOutcome =
  | { outcome: "created"; metaId: string; status: string | null; category: string | null }
  | { outcome: "refused"; error: string }
  | { outcome: "uncertain" }
  | { outcome: "not-connected" };

export function createWhatsAppPort(deps: { messages?: Pick<ReturnType<typeof whatsappMessages>, "sendTemplate">; templates?: ReturnType<typeof whatsappTemplatesApi> } = {}) {
  const messages = deps.messages ?? whatsappMessages();
  const templates = deps.templates ?? whatsappTemplatesApi();

  /** The connected number's business account and token; null when the shop's WhatsApp is not connected. */
  async function account(orgId: string): Promise<{ token: string; businessId: string } | null> {
    const connection = await channelConnectionRepository.find(orgId, SOCIAL_PLATFORM.WHATSAPP);
    if (!connection || connection.state !== CONNECTION_STATE.CONNECTED || !connection.externalBusinessId) return null;
    const secrets = await channelConnectionRepository.secretsById(connection.id);
    return secrets?.accessToken ? { token: decryptSecret(secrets.accessToken), businessId: connection.externalBusinessId } : null;
  }

  return {
    async createTemplate(orgId: string, template: TemplateDefinition): Promise<TemplateCreateOutcome> {
      const shop = await account(orgId);
      if (!shop) return { outcome: "not-connected" };
      try {
        return { outcome: "created", ...(await templates.create(shop.token, shop.businessId, template)) };
      } catch (error) {
        if (!(error instanceof MetaError) || error.code === SOCIAL_ERROR.UNCERTAIN) return { outcome: "uncertain" };
        return { outcome: "refused", error: error.code };
      }
    },

    /** Every template on the shop's account; null when not connected. Meta's errors are thrown. */
    async listTemplates(orgId: string): Promise<{ templates: MetaTemplate[]; complete: boolean } | null> {
      const shop = await account(orgId);
      return shop ? templates.list(shop.token, shop.businessId) : null;
    },

    /** False when not connected; Meta's errors are thrown, and the daily look deletes it again. */
    async deleteTemplate(orgId: string, metaId: string, name: string): Promise<boolean> {
      const shop = await account(orgId);
      if (!shop) return false;
      await templates.remove(shop.token, shop.businessId, metaId, name);
      return true;
    },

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

const notFaked = (): never => {
  throw new Error("whatsAppPort: method not faked");
};
const NOT_FAKED: WhatsAppPort = { sendTemplate: notFaked, createTemplate: notFaked, listTemplates: notFaked, deleteTemplate: notFaked };

/** The port campaigns sends through; a test swaps in one over a fake Graph client. */
const port = () => (current ??= createWhatsAppPort());

/** A multi-product message carries at most this many (Meta's MPM limit). */
const MAX_MESSAGE_PRODUCTS = 30;

/** The connected number whose catalogue is live, or null: only then can a message show products. */
async function liveCatalogueConnection(orgId: string): Promise<string | null> {
  const connection = await channelConnectionRepository.find(orgId, SOCIAL_PLATFORM.WHATSAPP);
  if (!connection || connection.state !== CONNECTION_STATE.CONNECTED) return null;
  const catalogue = await catalogueRepository.catalogueOf(connection.id);
  return catalogue?.state === CATALOGUE_STATE.LIVE ? connection.id : null;
}

/** Every product a message can show now, unordered, for a search the catalogue side narrows (whatsapp-campaigns Q24). */
async function productIdsOnWhatsApp(orgId: string): Promise<string[]> {
  const connectionId = await liveCatalogueConnection(orgId);
  return connectionId ? await catalogueRepository.productIdsOnWhatsApp(connectionId) : [];
}

/**
 * The shop's products a message can show now, as retailer ids, in the order asked (whatsapp-sending Q32): only a
 * connected number's live catalogue counts. `productIds` null lists the newest, for a picker. A read; never Meta.
 */
async function onWhatsApp(orgId: string, productIds: readonly string[] | null, take = MAX_MESSAGE_PRODUCTS): Promise<Array<{ productId: string; retailerId: string }>> {
  if (productIds?.length === 0) return [];
  const connectionId = await liveCatalogueConnection(orgId);
  if (!connectionId) return [];
  const items = await catalogueRepository.onWhatsApp(connectionId, productIds, productIds ? productIds.length : take);
  if (!productIds) return items;
  const byId = new Map(items.map((i) => [i.productId, i]));
  return productIds.flatMap((id) => byId.get(id) ?? []).slice(0, MAX_MESSAGE_PRODUCTS);
}

export const whatsAppPort = {
  sendTemplate: (orgId: string, message: TemplateSend) => port().sendTemplate(orgId, message),
  onWhatsApp,
  productIdsOnWhatsApp,
  createTemplate: (orgId: string, template: TemplateDefinition) => port().createTemplate(orgId, template),
  listTemplates: (orgId: string) => port().listTemplates(orgId),
  deleteTemplate: (orgId: string, metaId: string, name: string) => port().deleteTemplate(orgId, metaId, name),
  /** A test's fake; a method it leaves out throws rather than reach Meta. */
  use(port: Partial<WhatsAppPort> | null): void {
    current = port ? { ...NOT_FAKED, ...port } : null;
  },
};
