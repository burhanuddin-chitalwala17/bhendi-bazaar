import { z } from "zod";

import { CHAT_SWITCH } from "@server/listing/chat/chat.types";

const messageId = z.string().trim().min(1).max(64);

/** `GET …/chat?before=<id>` or `?after=<id>`: a page beside a message the device holds; neither is the latest page (R15). */
export const chatPageQuerySchema = z
  .object({ before: messageId.optional(), after: messageId.optional() })
  .strict()
  .refine((q) => !(q.before && q.after), { message: "Ask for earlier or newer messages, not both" });

/** `POST …/chat/switch`: where the seller went and the fact key open at that moment (R17, D11). */
export const chatSwitchSchema = z
  .object({
    to: z.enum([CHAT_SWITCH.TO_FORM, CHAT_SWITCH.TO_CHAT]),
    question: z.string().trim().min(1).max(64).nullable().default(null),
  })
  .strict();
