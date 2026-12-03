import { z } from "zod";
import { REPLY_TEXT_MAX } from "@server/inbox/inbox-send.types";

/**
 * A member's reply (social-selling inbox-core D6; R5, Q5): text up to 1,000 characters and, optionally,
 * one picture from the shop's library. `clientId` is made by the box once per reply, so a double tap
 * sends once.
 */
export const replySchema = z
  .object({
    clientId: z.string().uuid(),
    text: z.string().trim().max(REPLY_TEXT_MAX, "Up to 1,000 characters.").default(""),
    mediaId: z.string().min(1).max(64).optional(),
  })
  .refine((reply) => reply.text.length > 0 || reply.mediaId !== undefined, { message: "Write a reply or add a picture.", path: ["text"] });
export type ReplyInput = z.infer<typeof replySchema>;

/** A comment answered by one DM (inbox-instagram D3): words only, as Instagram's private reply takes. */
export const privateReplySchema = z.object({
  clientId: z.string().uuid(),
  text: z.string().trim().min(1, "Write a reply.").max(REPLY_TEXT_MAX, "Up to 1,000 characters."),
});
export type PrivateReplyInput = z.infer<typeof privateReplySchema>;

/** A template sent from a WhatsApp thread (inbox-whatsapp D3): which one, by id; its words and values are the server's. */
export const templateReplySchema = z.object({
  clientId: z.string().uuid(),
  templateId: z.string().min(1).max(64),
});
export type TemplateReplyInput = z.infer<typeof templateReplySchema>;

/**
 * A thread's ⋯ action (inbox-instagram D4; inbox-core R7): which one is a parameter of the one route,
 * and only what a platform declares is accepted by the service.
 */
export const conversationActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("hide_comment"), messageId: z.string().min(1).max(64) }),
  z.object({ action: z.literal("unhide_comment"), messageId: z.string().min(1).max(64) }),
  z.object({ action: z.literal("private_reply") }).merge(privateReplySchema),
  z.object({ action: z.literal("send_template") }).merge(templateReplySchema),
]);
export type ConversationActionInput = z.infer<typeof conversationActionSchema>;

/** Send checkout link from an order card (inbox-whatsapp D4): the items and prices are the server's, never the body's. */
export const orderLinkSchema = z.object({ clientId: z.string().uuid() });
export type OrderLinkInput = z.infer<typeof orderLinkSchema>;
