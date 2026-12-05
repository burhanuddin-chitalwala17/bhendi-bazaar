import { z } from "zod";
import { NUMBER_QUALITY, type NumberHealthDTO, type NumberQuality } from "../../channel-connection.types";
import { createGraphClient, type GraphClient } from "./graph-client";

/**
 * Making a claimed WhatsApp number ready, and reading its health (connect-whatsapp D3, D5): our app
 * subscribed to the account's webhooks, the Business app's one contact sync, a new number's
 * registration, and the number's name, quality, tier and payment method. Every call goes through
 * the one Graph client.
 */

const OK = z.object({ success: z.boolean() }).passthrough();
const id = z.union([z.string(), z.number()]).transform(String);

const PHONE = z
  .object({
    display_phone_number: z.string().optional(),
    verified_name: z.string().optional(),
    quality_rating: z.string().optional(),
    messaging_limit_tier: z.string().optional(),
  })
  .passthrough();
/** Meta's field for the account's billing (connect-whatsapp Q28): present once a payment method is attached. */
const ACCOUNT = z.object({ primary_funding_id: id.optional() }).passthrough();

const quality = (rating: string | undefined): NumberQuality | null =>
  rating === undefined ? null : ((Object.values(NUMBER_QUALITY) as string[]).includes(rating) ? (rating as NumberQuality) : NUMBER_QUALITY.UNKNOWN);

export function whatsappNumber(graph: GraphClient = createGraphClient()) {
  return {
    /** Idempotent at Meta: a second subscribe changes nothing, so a lost answer is retried safely. */
    async subscribe(token: string, businessId: string): Promise<void> {
      await graph.call(
        { host: "facebook", method: "POST", path: `/${encodeURIComponent(businessId)}/subscribed_apps`, step: "wa.subscribe", token, mayHaveTakenEffect: false },
        OK,
      );
    },

    async unsubscribe(token: string, businessId: string): Promise<void> {
      await graph.call(
        { host: "facebook", method: "DELETE", path: `/${encodeURIComponent(businessId)}/subscribed_apps`, step: "wa.unsubscribe", token, mayHaveTakenEffect: false },
        OK,
      );
    },

    /**
     * The Business app's contacts, once, within 24 hours of onboarding (parent Q12). A second call is
     * refused by Meta, so a lost answer is UNCERTAIN, never retried blind (ADR-0090).
     */
    async startContactSync(token: string, phoneId: string): Promise<void> {
      await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: `/${encodeURIComponent(phoneId)}/smb_app_data`,
          step: "wa.contact-sync",
          token,
          body: { messaging_product: "whatsapp", sync_type: "smb_app_state_sync" },
          mayHaveTakenEffect: true,
        },
        OK,
      );
    },

    /** A new number onto the Cloud API. Repeating it with the same PIN is accepted, so it is retried safely. */
    async register(token: string, phoneId: string, pin: string): Promise<void> {
      await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: `/${encodeURIComponent(phoneId)}/register`,
          step: "wa.register",
          token,
          body: { messaging_product: "whatsapp", pin },
          mayHaveTakenEffect: false,
        },
        OK,
      );
    },

    /** The card's words are made from these (Q8). */
    async health(token: string, businessId: string, phoneId: string): Promise<NumberHealthDTO> {
      const { data: phone } = await graph.call(
        {
          host: "facebook",
          method: "GET",
          path: `/${encodeURIComponent(phoneId)}`,
          step: "wa.read-number",
          token,
          query: { fields: "display_phone_number,verified_name,quality_rating,messaging_limit_tier" },
        },
        PHONE,
      );
      const { data: account } = await graph.call(
        { host: "facebook", method: "GET", path: `/${encodeURIComponent(businessId)}`, step: "wa.read-account", token, query: { fields: "primary_funding_id" } },
        ACCOUNT,
      );
      return {
        displayNumber: phone.display_phone_number ?? null,
        displayName: phone.verified_name ?? null,
        quality: quality(phone.quality_rating),
        tier: phone.messaging_limit_tier ?? null,
        paymentSet: Boolean(account.primary_funding_id),
      };
    },
  };
}

export type WhatsAppNumber = ReturnType<typeof whatsappNumber>;
