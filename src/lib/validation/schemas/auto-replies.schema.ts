import { autoReplySettingsChange, autoReplyTimingChange, autoReplyTry } from "@server/automations/auto-replies.types";

/** The Auto-replies tab's three writes (enquiry-autoreplies D1, D8): declared once beside the service that parses them again. */
export const autoReplySettingsSchema = autoReplySettingsChange;
export const autoReplyTimingSchema = autoReplyTimingChange;
export const autoReplyTrySchema = autoReplyTry;
