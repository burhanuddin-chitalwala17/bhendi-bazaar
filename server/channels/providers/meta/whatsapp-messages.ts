import { z } from "zod";
import { MetaShapeError } from "./errors";
import { createGraphClient, type GraphClient } from "./graph-client";

/**
 * A template message from a shop's number (whatsapp-sending D2). A send may have gone when its answer
 * is lost, so every failure that is not Meta's own refusal is UNCERTAIN (ADR-0090).
 */

const SENT = z.object({ messages: z.array(z.object({ id: z.string() })).min(1) }).passthrough();

export interface TemplateMessage {
  /** The buyer's number in digits only, or their WhatsApp id when no number is known. */
  to: { phone: string } | { bsuid: string };
  name: string;
  /** Meta's language code: "en", "hi". */
  language: string;
  /** The template's named blanks, in the template's order. */
  values: ReadonlyArray<{ name: string; text: string }>;
  /** Payloads for the template's quick-reply buttons, by index: a tap carries its payload back. */
  quickReplies?: ReadonlyArray<string>;
  /**
   * The products a multi-product (MPM) button opens: one section, its title, catalogue retailer ids (whatsapp-sending
   * Q32). The MPM button is the template's first; the first product is its thumbnail.
   */
  products?: { title: string; retailerIds: ReadonlyArray<string> };
  /** Our row id: Meta echoes it on every status (ADR-0090). */
  callbackRef: string;
}

/** The body Meta's `/messages` takes for one template message. */
export function templateBody(message: TemplateMessage): Record<string, unknown> {
  const recipient = "phone" in message.to ? { to: message.to.phone } : { recipient: message.to.bsuid };
  const components: Array<Record<string, unknown>> = [];
  if (message.values.length > 0) {
    components.push({ type: "body", parameters: message.values.map((v) => ({ type: "text", parameter_name: v.name, text: v.text })) });
  }
  (message.quickReplies ?? []).forEach((payload, index) =>
    components.push({ type: "button", sub_type: "quick_reply", index: String(index), parameters: [{ type: "payload", payload }] }),
  );
  if (message.products && message.products.retailerIds.length > 0) {
    const ids = message.products.retailerIds;
    components.push({
      type: "button",
      sub_type: "mpm",
      index: "0",
      parameters: [
        {
          type: "action",
          action: {
            thumbnail_product_retailer_id: ids[0],
            sections: [{ title: message.products.title, product_items: ids.map((id) => ({ product_retailer_id: id })) }],
          },
        },
      ],
    });
  }
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    ...recipient,
    type: "template",
    biz_opaque_callback_data: message.callbackRef,
    template: {
      name: message.name,
      language: { code: message.language },
      ...(components.length > 0 ? { components } : {}),
    },
  };
}

/** A free-form reply inside the 24-hour window (inbox-whatsapp D3): words, or one picture with its caption. */
export interface ChatMessage {
  to: TemplateMessage["to"];
  text: string | null;
  imageUrl: string | null;
  /** Up to three reply buttons under the words (enquiry-autoreplies D7). */
  buttons: ReadonlyArray<{ id: string; title: string }>;
  /** Our row id: Meta echoes it on every status (ADR-0090). */
  callbackRef: string;
}

/** The body Meta's `/messages` takes for one free-form reply. */
export function chatBody(message: ChatMessage): Record<string, unknown> {
  const recipient = "phone" in message.to ? { to: message.to.phone } : { recipient: message.to.bsuid };
  const base = { messaging_product: "whatsapp", recipient_type: "individual", ...recipient, biz_opaque_callback_data: message.callbackRef };
  if (message.imageUrl) return { ...base, type: "image", image: { link: message.imageUrl, ...(message.text ? { caption: message.text } : {}) } };
  if (message.buttons.length > 0) {
    return {
      ...base,
      type: "interactive",
      interactive: { type: "button", body: { text: message.text ?? "" }, action: { buttons: message.buttons.map((b) => ({ type: "reply", reply: { id: b.id, title: b.title } })) } },
    };
  }
  return { ...base, type: "text", text: { body: message.text ?? "", preview_url: true } };
}

const DONE = z.object({ success: z.boolean() }).passthrough();
const MEDIA = z.object({ url: z.string().url(), mime_type: z.string().optional(), file_size: z.coerce.number().optional() }).passthrough();

export function whatsappMessages(graph: GraphClient = createGraphClient()) {
  return {
    async send(token: string, phoneId: string, message: ChatMessage): Promise<{ platformMessageId: string }> {
      const { data } = await graph.call(
        { host: "facebook", method: "POST", path: `/${encodeURIComponent(phoneId)}/messages`, step: "wa.send-message", token, body: chatBody(message), mayHaveTakenEffect: true },
        SENT,
      );
      const id = data.messages[0]?.id;
      if (!id) throw new MetaShapeError("wa.send-message");
      return { platformMessageId: id };
    },

    /** Where a message's file is for the next five minutes (inbox-whatsapp D5): Meta's address, fetched with the token. */
    async media(token: string, mediaId: string): Promise<{ url: string; mimeType: string | null; size: number | null }> {
      const { data } = await graph.call({ host: "facebook", method: "GET", path: `/${encodeURIComponent(mediaId)}`, step: "wa.media", token }, MEDIA);
      return { url: data.url, mimeType: data.mime_type ?? null, size: data.file_size ?? null };
    },

    /** Blue ticks on the buyer's message, and "typing…" with it when asked (Meta ties the indicator to a read). */
    async markRead(token: string, phoneId: string, platformMessageId: string, typing: boolean): Promise<void> {
      await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: `/${encodeURIComponent(phoneId)}/messages`,
          step: typing ? "wa.typing" : "wa.mark-read",
          token,
          body: { messaging_product: "whatsapp", status: "read", message_id: platformMessageId, ...(typing ? { typing_indicator: { type: "text" } } : {}) },
        },
        DONE,
      );
    },

    async sendTemplate(token: string, phoneId: string, message: TemplateMessage): Promise<{ platformMessageId: string }> {
      const { data } = await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: `/${encodeURIComponent(phoneId)}/messages`,
          step: "wa.send-template",
          token,
          body: templateBody(message),
          mayHaveTakenEffect: true,
        },
        SENT,
      );
      const id = data.messages[0]?.id;
      if (!id) throw new MetaShapeError("wa.send-template");
      return { platformMessageId: id };
    },
  };
}
