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
  /** Our row id: Meta echoes it on every status (ADR-0090). */
  callbackRef: string;
}

/** The body Meta's `/messages` takes for one template message. */
export function templateBody(message: TemplateMessage): Record<string, unknown> {
  const recipient = "phone" in message.to ? { to: message.to.phone } : { recipient: message.to.bsuid };
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    ...recipient,
    type: "template",
    biz_opaque_callback_data: message.callbackRef,
    template: {
      name: message.name,
      language: { code: message.language },
      ...(message.values.length > 0
        ? { components: [{ type: "body", parameters: message.values.map((v) => ({ type: "text", parameter_name: v.name, text: v.text })) }] }
        : {}),
    },
  };
}

export function whatsappMessages(graph: GraphClient = createGraphClient()) {
  return {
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
